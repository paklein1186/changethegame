/** Ce qui change entre les territoires enregistrés d'une guilde et ceux qui sont cochés. */
export function territoryChanges(current: string[], selected: string[]): { added: string[]; removed: string[] } {
  return {
    added: selected.filter((id) => !current.includes(id)),
    removed: current.filter((id) => !selected.includes(id)),
  };
}
