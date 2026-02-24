// Allows TypeScript to accept CSS files imported as plain text strings.
// Used by the userscript build (esbuild loader: { '.css': 'text' }).
declare module '*.css' {
  const content: string;
  export default content;
}
