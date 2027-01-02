import { redirect } from "next/navigation";

// The accounts are now in the settings.
export default function AccountsPage() {
  redirect("/ajustes");
}
