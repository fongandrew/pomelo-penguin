// Type shim for the vendored three.js runtime. The .js next to this file is
// node_modules/three/build/three.module.min.js copied verbatim (same version as
// the `three` devDependency); its types come from @types/three. tsc resolves
// this .d.ts instead of parsing the minified bundle.
export * from 'three';
