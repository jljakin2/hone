import { redirect } from "next/navigation";

// A new note starts in the inbox, the one door for capture (decision 0015).
export default function NewNotePage() {
  redirect("/inbox");
}
