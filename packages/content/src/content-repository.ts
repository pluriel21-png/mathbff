import type { ContentRepository } from "@mathbff/domain";
import type { ValidatedContentDirectory } from "./directory-validator.ts";
import type { ContentStatus, GuidedSlotsExercise } from "./schemas.ts";

export type ContentListItem =
  | { id: string; type: "course"; status: ContentStatus; title: string }
  | { id: string; type: "skill"; status: ContentStatus; title: string }
  | { id: string; type: "exercise"; status: ContentStatus; title: string };

export class InMemoryContentRepository
  implements ContentRepository<ContentListItem, GuidedSlotsExercise>
{
  private readonly items: ContentListItem[];
  private readonly exercises: Map<string, GuidedSlotsExercise>;

  constructor(content: ValidatedContentDirectory) {
    this.items = [
      ...content.courses.map((course) => ({
        id: course.id,
        type: "course" as const,
        status: course.status,
        title: course.title,
      })),
      ...content.skills.map((skill) => ({
        id: skill.id,
        type: "skill" as const,
        status: skill.status,
        title: skill.title,
      })),
      ...content.exercises.map((exercise) => ({
        id: exercise.id,
        type: "exercise" as const,
        status: exercise.status,
        title: exercise.statement.title,
      })),
    ];
    this.exercises = new Map(
      content.exercises.map((exercise) => [exercise.id, exercise]),
    );
  }

  listItems(): readonly ContentListItem[] {
    return this.items.map((item) => ({ ...item }));
  }

  getExercise(id: string): GuidedSlotsExercise | undefined {
    return this.exercises.get(id);
  }
}
