use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{Error, ErrorKind, Result};

/// The reference to an object on the server. Objects are sent as their reference when passed as a parameter.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Representation {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub represents: String,
}

/// What a call returned.
#[derive(Debug)]
pub(crate) enum Resolved {
    /// The object the call was made on, or nothing.
    Empty,
    Null,
    Value(Value),
    Object(Representation),
    Objects(Vec<Representation>),
    Array(Vec<Resolved>),
    Bytes(Vec<u8>),
}

impl Resolved {
    pub(crate) fn into_value(self) -> Result<Value> {
        Ok(match self {
            Self::Empty | Self::Null => Value::Null,
            Self::Value(value) => value,
            Self::Object(object) => to_value(object)?,
            Self::Objects(objects) => to_value(objects)?,
            Self::Array(items) => Value::Array(items.into_iter().map(Self::into_value).collect::<Result<_>>()?),
            Self::Bytes(_) => return Err(Error::protocol("expected a value, but the server sent binary data")),
        })
    }
}

/// The assertions that passed on the server for a response.
pub(crate) fn assertions(generic: &Value) -> u64 {
    generic.pointer("/meta/assertions").and_then(Value::as_u64).unwrap_or(0)
}

pub(crate) fn resolve(mut generic: Value) -> Result<Resolved> {
    // Calls that return nothing are answered with an empty object.
    if generic.as_object().is_some_and(serde_json::Map::is_empty) {
        return Ok(Resolved::Empty);
    }

    let Some(kind) = generic.get("type").and_then(Value::as_str).map(str::to_owned) else {
        return Err(Error::protocol(format!("the response has no type: {generic}")));
    };
    let value = generic.get_mut("value").map(Value::take).unwrap_or(Value::Null);

    Ok(match kind.as_str() {
        "GenericSelf" | "GenericUndefined" | "Dialog" => Resolved::Empty,
        "GenericNull" => Resolved::Null,
        "GenericValue" | "GenericValues" => Resolved::Value(value),
        "GenericObject" => Resolved::Object(from_value(generic)?),
        "GenericObjects" => Resolved::Objects(from_value(value)?),
        "GenericArray" => Resolved::Array(from_value::<Vec<Value>>(value)?.into_iter().map(resolve).collect::<Result<_>>()?),
        "PuthAssertion" => Resolved::Value(generic),
        "ExpectationFailed" => {
            return Err(ErrorKind::Expectation {
                message: text(&value, "message").unwrap_or_else(|| "The expectation failed.".to_owned()),
                expected: value.get("expected").cloned(),
                actual: value.get("actual").cloned(),
            }
            .into());
        }
        "error" => {
            return Err(ErrorKind::Server {
                code: text(&generic, "code"),
                message: text(&generic, "message").unwrap_or_else(|| "The server reported an error.".to_owned()),
            }
            .into());
        }
        other => return Err(Error::protocol(format!("unexpected response type {other}"))),
    })
}

fn text(value: &Value, key: &str) -> Option<String> {
    value.get(key).and_then(Value::as_str).map(str::to_owned)
}

pub(crate) fn from_value<T: serde::de::DeserializeOwned>(value: Value) -> Result<T> {
    serde_json::from_value(value).map_err(|error| Error::protocol(format!("unexpected return value: {error}")))
}

pub(crate) fn to_value(value: impl Serialize) -> Result<Value> {
    serde_json::to_value(value).map_err(|error| Error::protocol(format!("the value can't be sent as JSON: {error}")))
}
