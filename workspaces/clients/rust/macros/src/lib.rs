//! The `#[puth::test]` attribute. It only rewrites the signature of a test: what a test does around its body is in
//! `puth::test`.

use proc_macro2::{Span, TokenStream};
use quote::{quote, quote_spanned};
use syn::spanned::Spanned;
use syn::{FnArg, Ident, ItemFn, Type};

/// Runs a test with the browsers it takes as arguments.
///
/// ```ignore
/// #[puth::test]
/// async fn the_page_loads(browser: Browser) {
///     browser.visit("https://example.com").assert_see("Example Domain").await;
/// }
/// ```
///
/// A test that also takes a Laravel `Application` is a `#[laravel::test]`, and the application answers the requests
/// of its browsers. Arguments of the attribute are those of `#[laravel::test]`.
#[proc_macro_attribute]
pub fn test(args: proc_macro::TokenStream, item: proc_macro::TokenStream) -> proc_macro::TokenStream {
    let function = syn::parse_macro_input!(item as ItemFn);

    expand(args.into(), function).unwrap_or_else(syn::Error::into_compile_error).into()
}

enum Argument {
    Application,
    Browser,
}

fn expand(args: TokenStream, function: ItemFn) -> syn::Result<TokenStream> {
    let signature = &function.sig;
    if signature.asyncness.is_none() {
        return Err(syn::Error::new_spanned(signature.fn_token, "a Puth test is an `async fn`"));
    }

    let arguments = signature.inputs.iter().map(argument).collect::<syn::Result<Vec<_>>>()?;
    let application = match arguments.iter().filter(|(argument, _)| matches!(argument, Argument::Application)).count() {
        0 => None,
        1 => arguments.iter().find_map(|(argument, ty)| matches!(argument, Argument::Application).then_some(*ty)),
        _ => return Err(syn::Error::new_spanned(&signature.inputs, "a test takes one `Application` argument")),
    };

    let ItemFn { attrs, vis, sig, .. } = &function;
    let name = &sig.ident;
    let output = &sig.output;
    let path = quote! { ::core::concat!(::core::module_path!(), "::", ::core::stringify!(#name)) };
    let app = Ident::new("application", Span::mixed_site());
    let passed = arguments.iter().map(|(argument, ty)| match argument {
        Argument::Application => quote! { #app },
        Argument::Browser => quote_spanned! { ty.span() => ::puth::test::browser().await },
    });

    Ok(match application {
        Some(ty) => quote! {
            #(#attrs)*
            #[::laravel::test(#args)]
            #vis async fn #name(#app: #ty) #output {
                #function
                let test = ::puth::laravel::test(&#app, #path);
                ::puth::test::run(test, async move { #name(#(#passed),*).await }).await
            }
        },
        None if !args.is_empty() => {
            return Err(syn::Error::new_spanned(
                args,
                "these are arguments of `#[laravel::test]`, which needs the test to take an `Application`",
            ));
        }
        None => quote! {
            #(#attrs)*
            #[::core::prelude::v1::test]
            #vis fn #name() #output {
                #function
                let test = ::puth::test::Test::new(#path);
                ::puth::test::block_on(::puth::test::run(test, async move { #name(#(#passed),*).await }))
            }
        },
    })
}

/// What a test asks for with an argument, which is decided by the name of its type.
fn argument(argument: &FnArg) -> syn::Result<(Argument, &Type)> {
    let unsupported = || syn::Error::new_spanned(argument, "a test takes `Browser` arguments and one `Application`");

    let FnArg::Typed(typed) = argument else {
        return Err(unsupported());
    };
    let Type::Path(path) = &*typed.ty else {
        return Err(unsupported());
    };

    match path.path.segments.last().map(|segment| segment.ident.to_string()).as_deref() {
        Some("Application") => Ok((Argument::Application, &*typed.ty)),
        Some("Browser") => Ok((Argument::Browser, &*typed.ty)),
        _ => Err(unsupported()),
    }
}
