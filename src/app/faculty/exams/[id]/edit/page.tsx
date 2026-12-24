"use client";

import { useParams } from "next/navigation";
import { ExamBuilder } from "../../_components/exam-builder";

export default function EditExamPage() {
  const params = useParams<{ id: string }>();
  return <ExamBuilder examId={params.id} />;
}
