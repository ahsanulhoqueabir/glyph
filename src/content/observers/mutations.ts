import type { PlatformAdapter } from '@/adapters/base.adapter';
import { debounce } from '@/shared/utils/debounce';

/**
 * Watches the conversation subtree and reports which messages changed
 * (debounced), so restoration re-runs only for affected messages.
 * `structural` is true when messages were added/removed (lazy loading, new
 * turns, branch switches), which warrants a full pass.
 */
export function watchMessages(
  adapter: PlatformAdapter,
  doc: Document,
  onChange: (changed: Set<string>, structural: boolean) => void,
  wait = 300,
): () => void {
  let pending = new Set<string>();
  let structural = false;
  const flush = debounce(() => {
    const changed = pending;
    const s = structural;
    pending = new Set();
    structural = false;
    onChange(changed, s);
  }, wait);

  const isOwnUi = (n: Node) => n.nodeType === Node.ELEMENT_NODE && (n as Element).hasAttribute('data-glyph-ui');

  const observer = new MutationObserver((records) => {
    let relevant = false;
    for (const r of records) {
      if (isOwnUi(r.target)) continue;
      const msg = adapter.findMessageForNode(r.target);
      if (msg) {
        pending.add(msg.id);
        relevant = true;
      } else if (r.type === 'childList' && (r.addedNodes.length || r.removedNodes.length)) {
        // Nodes added/removed outside a message: possibly new message containers.
        for (const n of Array.from(r.addedNodes).concat(Array.from(r.removedNodes))) {
          if (n.nodeType === Node.ELEMENT_NODE && !isOwnUi(n)) { structural = true; relevant = true; break; }
        }
      }
    }
    if (relevant) flush();
  });

  let root = adapter.getObserveRoot(doc);
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  // The observe root itself may be replaced on navigation; re-attach when it is.
  const rootWatch = setInterval(() => {
    const next = adapter.getObserveRoot(doc);
    if (next !== root) {
      observer.disconnect();
      root = next;
      observer.observe(root, { childList: true, subtree: true, characterData: true });
      structural = true;
      flush();
    }
  }, 1500);

  return () => {
    observer.disconnect();
    clearInterval(rootWatch);
    flush.cancel();
  };
}
