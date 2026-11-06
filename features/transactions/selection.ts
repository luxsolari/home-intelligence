/** Only visible, selectable movements may be submitted in a bulk action. */
export function visibleSelection(selected: ReadonlySet<string>, selectableIds: ReadonlySet<string>): Set<string> {
  return new Set([...selected].filter((id) => selectableIds.has(id)))
}
