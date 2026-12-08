"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Baby, BookOpen, GraduationCap, School, Languages, Sun, Moon, ArrowLeft } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CURRICULA, type Curriculum, type Level, type Grade } from "@/lib/data/curriculum-data";
import { useLanguage } from "@/lib/contexts/language-context";

const levelIcons = { kg: Baby, primary: School, preparatory: BookOpen, secondary: GraduationCap, summer_levels: BookOpen };

export function CurriculumSignupDialog({ curriculumId, children }: {
  curriculumId: Curriculum["id"];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { language } = useLanguage();
  const ar = language === "ar";
  const curriculum = CURRICULA.find(item => item.id === curriculumId)!;
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<Level | null>(null);
  const [curriculumType, setCurriculumType] = useState<"morning" | "evening" | null>(null);
  const [track, setTrack] = useState<"arabic" | "languages" | null>(null);
  const tracks = curriculum.languages.filter(item => item.level === level?.id);
  const needsType = curriculumId === "egyptian" && !curriculumType;
  const needsTrack = tracks.length > 0 && !track;
  const step = !level ? "level" : needsType ? "type" : needsTrack ? "track" : "grade";
  const title = step === "level" ? (ar ? "اختر المرحلة الدراسية" : "Choose your stage")
    : step === "type" ? (ar ? "اختر موعد الدراسة" : "Choose your study schedule")
    : step === "track" ? (ar ? "اختر لغة الدراسة" : "Choose your study language")
    : (ar ? "اختر الصف الدراسي" : "Choose your grade");

  function selectGrade(grade: Grade) {
    const params = new URLSearchParams({ curriculum: curriculumId, level: grade.level, grade: grade.id });
    if (curriculumType) params.set("curriculumType", curriculumType);
    if (grade.language) params.set("language", grade.language);
    setOpen(false);
    router.push(`/sign-up?${params.toString()}`);
  }

  const options = step === "level" ? curriculum.levels.map(item => ({
    id: item.id, label: item.name, Icon: levelIcons[item.id], select: () => setLevel(item),
  })) : step === "type" ? (["morning", "evening"] as const).map(type => ({
    id: type, label: type === "morning" ? (ar ? "صباحي" : "Morning") : (ar ? "مسائي" : "Evening"),
    Icon: type === "morning" ? Sun : Moon, select: () => setCurriculumType(type),
  })) : step === "track" ? tracks.map(item => ({
    id: item.id, label: item.name, Icon: Languages, select: () => setTrack(item.id),
  })) : curriculum.grades.filter(item => item.level === level?.id && (!track || item.language === track)).map(item => ({
    id: item.id, label: item.name, Icon: GraduationCap, select: () => selectGrade(item),
  }));

  function goBack() {
    if (step === "grade" && track) setTrack(null);
    else if ((step === "grade" || step === "track") && curriculumType) setCurriculumType(null);
    else { setLevel(null); setTrack(null); setCurriculumType(null); }
  }

  return (
    <Dialog open={open} onOpenChange={value => {
      setOpen(value);
      if (value) { setLevel(null); setTrack(null); setCurriculumType(null); }
    }}>
      <DialogTrigger asChild>
        <Button className="w-full bg-[#090919] hover:bg-[#090919]/90 text-white font-semibold py-3 mt-auto">{children}</Button>
      </DialogTrigger>
      <DialogContent dir={ar ? "rtl" : "ltr"} className="max-h-[85dvh] overflow-y-auto rounded-2xl sm:max-w-2xl">
        <DialogHeader className="px-6 text-center sm:text-center">
          <p className="text-sm text-muted-foreground">{curriculum.name}{level ? ` · ${level.name}` : ""}</p>
          <DialogTitle className="text-2xl">{title}</DialogTitle>
          <DialogDescription>{ar ? "حدد اختيارك للمتابعة إلى إنشاء حسابك بالبيانات المختارة." : "Choose your options to continue to signup with your selections."}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {options.map(({ id, label, Icon, select }) => (
            <button key={id} type="button" onClick={select}
              className="flex min-h-36 flex-col items-center justify-center gap-3 rounded-xl border bg-white p-4 text-center text-gray-900 transition hover:border-[#090919] hover:bg-gray-50 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#090919]">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#090919]/5"><Icon className="h-6 w-6" aria-hidden="true" /></span>
              <span className="text-sm font-semibold">{label}</span>
            </button>
          ))}
        </div>
        {level && <Button variant="ghost" onClick={goBack} className="justify-self-start"><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{ar ? "رجوع" : "Back"}</Button>}
      </DialogContent>
    </Dialog>
  );
}
