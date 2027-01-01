import React from 'react';

// Keep file URLs out of Docusaurus page routing and its trailing-slash policy.
export default function Download({ href, children }) {
  return <a href={href} download={href.substring(1)}>{children}</a>;
}
