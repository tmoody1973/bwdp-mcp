/** The only way a panel makes elements: text stays text, and only these props can be set. */
type Listeners = { [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void };

export type Props = {
  class?: string; text?: string; title?: string; role?: string; type?: "button"; disabled?: boolean;
  scope?: "col" | "row"; on?: Listeners;
  [aria: `aria-${string}`]: string;
  [data: `data-${string}`]: string;
};

const ATTRIBUTE = /^(class|title|role|type|scope|aria-[a-z]+|data-[a-z-]+)$/;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Props = {}, ...children: Array<Node | string>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const { text, disabled, on, ...attributes } = props;
  for (const [name, value] of Object.entries(attributes)) {
    if (!ATTRIBUTE.test(name)) throw new Error(`Prop not allowed: ${name}`);
    node.setAttribute(name, String(value));
  }
  if (disabled) node.setAttribute("disabled", "");
  for (const [type, listener] of Object.entries(on ?? {})) {
    if (typeof listener !== "function") throw new Error(`Listener for ${type} must be a function`);
    node.addEventListener(type, listener as EventListener);
  }
  if (text !== undefined) node.textContent = text;
  node.append(...children);
  return node;
}
