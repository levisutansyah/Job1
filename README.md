# Rust WebAssembly booking module

The site can be served as a static website. To enable Rust-powered booking validation and message generation, install Rust, add the `wasm32-unknown-unknown` target with `rustup target add wasm32-unknown-unknown`, install `wasm-pack` with `cargo install wasm-pack`, then run this command from the project root:

```powershell
wasm-pack build wasm --target web --release --out-dir ../pkg
```

Serve the project over HTTP (for example, with VS Code Live Server) so the browser can load the generated WebAssembly module. The generated `pkg` directory is build output and should be regenerated after changing the Rust crate. Until it exists, the booking form retains its original JavaScript behavior.
