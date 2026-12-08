const KEYS: [string, string][] = [
  ['Type anything', 'New task at the bottom of the list'],
  ['⌘N  or  ⌘↩', 'New task below the selected one'],
  ['↑  ↓', 'Move between tasks'],
  ['→  ←', 'Open or close a branch'],
  ['Space', 'Tick or untick'],
  ['Tab  /  ⇧Tab', 'Nest under the task above / move out a level'],
  ['⌘I', 'Open the info panel'],
  ['Delete', 'Delete (⌘Z to undo)'],
  ['Double-click', 'Rename'],
  ['Swipe right', 'Tick or untick (trackpad or touch)'],
  ['Swipe left', 'Delete'],
  ['Esc', 'Clear the selection'],
];

export function Shortcuts({ onClose }: { onClose(): void }) {
  return (
    <div className="shortcuts" role="dialog" aria-label="Keyboard shortcuts" onClick={onClose}>
      <dl onClick={(e) => e.stopPropagation()}>
        {KEYS.map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
        ))}
      </dl>
    </div>
  );
}
