// The bundler turns these files into plain strings.
declare module "*.md" {
  const text: string;
  export default text;
}
