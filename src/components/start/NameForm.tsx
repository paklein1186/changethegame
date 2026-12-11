import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fullName } from "@/lib/startFinish";

/** Prénom et nom, demandés juste après la création, quand Google ne les a pas donnés. */
export function NameForm({ title, submitLabel, saving, onSubmit }: {
  title: string; submitLabel: string; saving: boolean; onSubmit: (name: string) => void;
}) {
  const { t } = useTranslation();
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const name = fullName(first, last);
  return (
    <form className="space-y-4 rounded-2xl border border-border bg-card p-6" onSubmit={(e) => { e.preventDefault(); if (name) onSubmit(name); }}>
      <div>
        <h1 className="font-display text-xl font-bold text-balance">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("initiativeStart.finish.nameHint")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="first-name">{t("initiativeStart.finish.firstName")}</Label>
          <Input id="first-name" autoComplete="given-name" value={first} maxLength={40} onChange={(e) => setFirst(e.target.value)} required />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="last-name">{t("initiativeStart.finish.lastName")}</Label>
          <Input id="last-name" autoComplete="family-name" value={last} maxLength={40} onChange={(e) => setLast(e.target.value)} />
        </div>
      </div>
      <Button type="submit" className="w-full" disabled={saving || !name}>
        {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{submitLabel}<ArrowRight className="ml-1.5 h-4 w-4" />
      </Button>
    </form>
  );
}
