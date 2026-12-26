export interface ContentRepository<TItem, TExercise> {
  listItems(): readonly TItem[];
  getExercise(id: string): TExercise | undefined;
}
