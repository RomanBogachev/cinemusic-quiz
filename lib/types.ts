export type QuizTypeSlug = "photo" | "music" | "video" | "description";
export type QuestionMediaType = "text" | "image" | "audio" | "video";
export type QuizKindType = QuizTypeSlug;

export type CategoryMeta = {
  type: QuizTypeSlug;
  name: string;
  displayName: string;
  description: string;
  icon: "image" | "music" | "video" | "description";
  accent: string;
  badgeClassName: string;
  cardClassName: string;
  iconClassName: string;
};

export type ApiError = {
  error: string;
};
