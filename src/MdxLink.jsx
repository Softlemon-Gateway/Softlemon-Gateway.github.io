// Wraps Zudoku's default MDX `a` handler so links to files served as-is from
// public/ (the Postman collections and the raw specs) are plain downloads.
// The default turns every link that does not start with "http" into a router
// link. There is no route for a static file, so the click ends on the not
// found page and the file is never requested. Every other link is passed
// through untouched. Registered via mdx.components in zudoku.config.jsx, which
// also covers the markdown in the spec descriptions.
//
// MdxComponents is not part of Zudoku's public export map, imported from the
// shipped source. Revisit if a Zudoku upgrade moves the file.
import { MdxComponents } from "../node_modules/zudoku/src/lib/util/MdxComponents.tsx";

const OriginalLink = MdxComponents.a;

const STATIC_FILE = /^\/(collections|specs)\//;

export const MdxLink = ({ node, ...props }) =>
  STATIC_FILE.test(props.href ?? "") ? (
    <a {...props} download />
  ) : (
    <OriginalLink node={node} {...props} />
  );
