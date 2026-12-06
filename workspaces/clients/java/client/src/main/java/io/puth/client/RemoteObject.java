package io.puth.client;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.lang.reflect.Array;
import java.lang.reflect.Constructor;
import java.net.http.HttpResponse;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Logger;

/**
 * An object on the instance, like a browser. The classes in io.puth.client.remote are generated from the server
 * source and call the instance through callFunc.
 */
public class RemoteObject {
    protected Context context;
    protected RemoteObject parent;

    protected String id;
    protected String type;
    protected String represents;

    private static final ObjectMapper objectMapper = new ObjectMapper();
    private static final Logger logger = Logger.getLogger(RemoteObject.class.getName());

    public RemoteObject(String id, String type, String represents, RemoteObject parent, Context context) {
        this.id = id;
        this.type = type;
        this.represents = represents;
        this.parent = parent;
        this.context = context;
    }

    protected Object callFunc(String function) {
        return this.callFunc(function, new Object[]{});
    }

    /**
     * Calls a function of this object on the instance. Throws an AssertionError when an assertion did not hold, and
     * a {@link PuthException} when the instance could not run the call.
     */
    protected Object callFunc(String function, Object[] parameters) {
        return context.call(this, function, parameters);
    }

    /**
     * Calls a function that returns a value. The instance answers one that returned nothing like one that returned
     * its object, which is null here.
     */
    protected Object callFuncValue(String function, Object[] parameters) {
        Object returned = callFunc(function, parameters);

        return returned == this ? null : returned;
    }

    /**
     * Calls a function that returns a list, as an array of the given type. The instance answers a list of values
     * that are not all scalars, and an empty one, as a JSON array, which is a List here and not an array.
     */
    protected <T> T[] callFuncArray(Class<T> type, String function, Object[] parameters) {
        Object returned = callFunc(function, parameters);
        List<?> values;
        if (returned instanceof List) {
            values = (List<?>) returned;
        } else if (returned instanceof Object[]) {
            values = Arrays.asList((Object[]) returned);
        } else {
            throw new PuthException(function + " returned " + returned + " instead of a list.");
        }

        T[] array = typedArray(type, values.size());
        for (int i = 0; i < array.length; i++) {
            array[i] = type.cast(values.get(i));
        }

        return array;
    }

    protected Object getProperty(String property) {
        return context.get(this, property);
    }

    public Object getPropertyValue(String property) {
        return getProperty(property);
    }

    /** Turns the answer of the instance into what the call returns. Binary data, like a screenshot, is a byte[]. */
    Object parse(HttpResponse<byte[]> response, String step) {
        if (response.statusCode() != 200) {
            throw new PuthException(step + " failed: the Puth instance answered " + response.statusCode() + " "
                    + new String(response.body()).trim(), null, step, null);
        }
        if (response.headers().firstValue("Content-Type").orElse("").contains("application/octet-stream")) {
            return response.body();
        }

        Map<String, Object> body;
        try {
            body = objectMapper.readValue(response.body(), new TypeReference<>() {});
        } catch (Exception e) {
            throw new PuthException(step + " failed: the Puth instance answered with something that is not understood.", null, step, e);
        }
        if (context.isDebug()) {
            logger.info("[" + represents + "] return: " + body);
        }

        return body.isEmpty() ? this : parseGeneric(body, step);
    }

    @SuppressWarnings("unchecked")
    private Object parseGeneric(Map<String, Object> generic, String step) {
        Object typeObj = generic.get("type");
        if (typeObj == null) {
            throw new PuthException(step + " failed: the answer of the instance has no type.", null, step, null);
        }
        String type = String.valueOf(typeObj);

        // Assertions that passed on the server, counted like PHPUnit's addToAssertionCount().
        Map<String, Object> meta = (Map<String, Object>) generic.get("meta");
        if (meta != null && meta.get("assertions") instanceof Number) {
            context.addToAssertionCount(((Number) meta.get("assertions")).intValue());
        }

        switch (type) {
            case "ExpectationFailed":
                throw expectationFailed(generic, step);
            case "error": {
                String message = generic.get("message") == null ? "The server reported an error." : String.valueOf(generic.get("message"));
                String code = generic.get("code") == null ? null : String.valueOf(generic.get("code"));
                throw new PuthException(step + " failed: " + message, code, step, null);
            }
            case "GenericValue":
            case "GenericValues":
                return generic.get("value");
            case "GenericObject":
                return resolveRemoteObject(generic);
            case "GenericObjects": {
                List<Map<String, Object>> values = (List<Map<String, Object>>) generic.get("value");
                if (values.isEmpty()) {
                    return new RemoteObject[]{};
                }
                RemoteObject[] rtn = typedArray(resolveRemoteObject(values.get(0)).getClass(), values.size());
                for (int i = 0; i < values.size(); i++) {
                    rtn[i] = resolveRemoteObject(values.get(i));
                }

                return rtn;
            }
            case "GenericArray": {
                List<Map<String, Object>> values = (List<Map<String, Object>>) generic.get("value");
                Object[] rtn = new Object[values.size()];
                for (int i = 0; i < values.size(); i++) {
                    rtn[i] = parseGeneric(values.get(i), step);
                }

                return rtn;
            }
            case "GenericNull":
                return null;
            case "GenericSelf":
            case "GenericUndefined":
            case "Dialog":
                return this;
            case "PuthAssertion":
                return generic;
            default:
                throw new PuthException(step + " failed: the instance answered with the unknown type " + type + ".", null, step, null);
        }
    }

    @SuppressWarnings("unchecked")
    public <T> T[] typedArray(Class<T> cls, int size) {
        return (T[]) Array.newInstance(cls, size);
    }

    /**
     * An assertion that did not hold: the AssertionFailedError of JUnit and other frameworks if it is there, with
     * what was expected and found, otherwise a plain AssertionError.
     */
    @SuppressWarnings("unchecked")
    private AssertionError expectationFailed(Map<String, Object> generic, String step) {
        Map<String, Object> value = generic.get("value") instanceof Map ? (Map<String, Object>) generic.get("value") : Map.of();
        String message = step + " failed: " + (value.get("message") == null ? "The expectation failed." : value.get("message"));

        try {
            Class<?> failed = Class.forName("org.opentest4j.AssertionFailedError");
            if (value.containsKey("expected") || value.containsKey("actual")) {
                return (AssertionError) failed.getConstructor(String.class, Object.class, Object.class)
                        .newInstance(message, value.get("expected"), value.get("actual"));
            }

            return (AssertionError) failed.getConstructor(String.class).newInstance(message);
        } catch (ReflectiveOperationException | LinkageError e) {
            return new AssertionError(message);
        }
    }

    /**
     * Resolves and creates the appropriate RemoteObject subclass based on the 'represents' value.
     */
    private RemoteObject resolveRemoteObject(Map<String, Object> generic) {
        String id = String.valueOf(generic.get("id"));
        String type = String.valueOf(generic.get("type"));
        String represents = String.valueOf(generic.get("represents"));

        try {
            Class<?> clazz = Class.forName("io.puth.client.remote." + represents);
            if (RemoteObject.class.isAssignableFrom(clazz)) {
                Constructor<?> constructor = clazz.getConstructor(String.class, String.class, String.class, RemoteObject.class, Context.class);

                return (RemoteObject) constructor.newInstance(id, type, represents, this, this.context);
            }
        } catch (ReflectiveOperationException e) {
            // An object of the server that has no generated class, like an element.
        }

        return new RemoteObject(id, type, represents, this, context);
    }

    public String getId() {
        return id;
    }

    public String getType() {
        return type;
    }

    public String getRepresents() {
        return represents;
    }

    public String getBaseUrl() {
        return context.getBaseUrl();
    }

    public Map<String, Object> serialize() {
        Map<String, Object> data = new HashMap<>();
        data.put("id", getId());
        data.put("type", getType());
        data.put("represents", getRepresents());
        return data;
    }

    @Override
    public String toString() {
        return "RemoteObject(" + getRepresents() + ", " + getId() + ")";
    }
}
