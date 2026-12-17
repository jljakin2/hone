import { redirect } from "next/navigation";

// A new note starts in the inbox's capture, the one door for capture (decision 0019).
export default function NewNotePage() {
  redirect("/inbox?new");
}
