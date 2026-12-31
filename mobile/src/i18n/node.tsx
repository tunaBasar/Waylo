// A translated sentence with a React element at one placeholder (a bold price, a link): the whole sentence stays one
// key, the translated text is split at the placeholder. Same name and signature on the web: frontend/src/lib/i18n-node.tsx.
import { Fragment, type ReactNode } from 'react';
import type { TFn, Values } from './i18n';

const MARK = '\u0000';

/** tNode(t, "Gecelik {price}'den", 'price', <b>{price}</b>) gives ["Gecelik ", <b/>, "'den"] in the chosen language. */
export function tNode(t: TFn, text: string, name: string, node: ReactNode, values?: Values): ReactNode {
  const [before, ...rest] = t(text, { ...values, [name]: MARK }).split(MARK);
  if (rest.length === 0) return before;
  return (
    <>
      {before}
      <Fragment key="node">{node}</Fragment>
      {rest.join(MARK)}
    </>
  );
}
