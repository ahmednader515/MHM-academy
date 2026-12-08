import { CURRICULA, type Curriculum, type Level, type Grade } from "@/lib/data/curriculum-data";

type SignupSelection = {
  curriculum: Curriculum["id"] | null;
  curriculumType: "morning" | "evening" | null;
  level: Level["id"] | null;
  language: Grade["language"];
  grade: string | null;
};

// Resolve IDs against the shared catalog rather than trusting URL values.
export function getSignupSelection(params: URLSearchParams): SignupSelection {
  const curriculum = CURRICULA.find(item => item.id === params.get("curriculum"));
  const level = curriculum?.levels.find(item => item.id === params.get("level"));
  const grade = level && curriculum?.grades.find(item =>
    item.id === params.get("grade") && item.level === level.id
  );
  const type = params.get("curriculumType");

  return {
    curriculum: curriculum?.id ?? null,
    curriculumType: curriculum?.id === "egyptian" && (type === "morning" || type === "evening") ? type : null,
    level: level?.id ?? null,
    language: grade?.language ?? null,
    grade: grade?.id ?? null,
  };
}
