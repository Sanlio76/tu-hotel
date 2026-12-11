import { redirect } from "next/navigation";

import { requireAgendaEditorPage } from "@/lib/auth/session";

export default async function EditorHomePage() {
  await requireAgendaEditorPage();
  redirect("/editor/eventos");
}
