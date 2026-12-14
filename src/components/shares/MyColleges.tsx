/**
 * « Mes collèges » : un·e sociétaire (part agréée) choisit jusqu'à trois maisons où siéger ; une organisation
 * sociétaire y siège par la personne que ses admins désignent. La base décide (`choose_colleges`,
 * `designate_college_member`) ; cet écran n'affiche que ce que renvoie `my_college_seats`.
 */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark, Loader2, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { translateTopicName } from "@/lib/entityLabels";
import {
  type CollegeHolder,
  type House,
  MAX_COLLEGE_SEATS,
  chooseColleges,
  collegeSelectionProblem,
  collegeServerError,
  designateCollegeMember,
  diffColleges,
  fetchMyCollegeSeats,
  filterHouses,
  seatsLeft,
} from "@/lib/colleges";

const SEATS_KEY = "my-college-seats";

function useHouses(enabled: boolean) {
  return useQuery({
    queryKey: ["college-houses"],
    enabled,
    staleTime: 300_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("topics")
        .select("id, name, slug")
        .eq("is_deleted", false)
        .order("name");
      if (error) throw error;
      return (data ?? []) as House[];
    },
  });
}

function useErrorText() {
  const { t } = useTranslation();
  return (e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    const code = collegeServerError(msg);
    return code ? t(`colleges.errors.${code}`) : msg;
  };
}

function HolderCard({ holder, houses }: { holder: CollegeHolder; houses: House[] }) {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const errorText = useErrorText();
  const current = useMemo(() => holder.seats.map((s) => s.topic_id), [holder.seats]);
  const [selected, setSelected] = useState<string[]>(current);
  const [query, setQuery] = useState("");
  const [designee, setDesignee] = useState<string>(holder.designated_user_id ?? "");

  useEffect(() => setSelected(current), [current]);
  useEffect(() => setDesignee(holder.designated_user_id ?? ""), [holder.designated_user_id]);

  const label = (h: { name: string }) => translateTopicName(h.name, t);
  const formatDate = (d: string) => new Date(d).toLocaleDateString(i18n.language, { day: "numeric", month: "long", year: "numeric" });

  const problem = collegeSelectionProblem(current, selected, holder.next_change_at);
  const { added, removed } = diffColleges(current, selected);
  const dirty = added.length + removed.length > 0;
  const isCompany = holder.kind === "company";
  const needsDesignee = isCompany && !holder.designated_user_id;

  const save = useMutation({
    mutationFn: () => chooseColleges(selected, holder.company_id),
    onSuccess: () => {
      toast({ title: t("colleges.saved") });
      qc.invalidateQueries({ queryKey: [SEATS_KEY] });
    },
    onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });

  const designate = useMutation({
    mutationFn: () => designateCollegeMember(holder.company_id!, designee),
    onSuccess: () => {
      toast({ title: t("colleges.designated") });
      qc.invalidateQueries({ queryKey: [SEATS_KEY] });
    },
    onError: (e) => toast({ title: errorText(e), variant: "destructive" }),
  });

  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => (on ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id)));

  const visible = filterHouses(houses, query, label);

  return (
    <div className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-display font-semibold text-lg">
            {isCompany ? t("colleges.companyTitle", { name: holder.company_name ?? "" }) : t("colleges.personTitle")}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">{t("colleges.shares", { count: holder.shares })}</p>
        </div>
        <Badge variant="outline">{t("colleges.seatsLeft", { count: seatsLeft(holder.seats.length) })}</Badge>
      </div>

      {holder.seats.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {holder.seats.map((s) => (
            <Link key={s.id} to={`/topics/${s.topic_slug}`} className={badgeVariants({ variant: "secondary" })}>
              {label({ name: s.topic_name })}
            </Link>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t("colleges.noSeat")}</p>
      )}

      {isCompany && (
        <p className="text-sm text-muted-foreground">
          {holder.designated_name
            ? t("colleges.sitsFor", { name: holder.designated_name })
            : t("colleges.noDesignee")}
        </p>
      )}

      <p className="text-xs text-muted-foreground">
        {holder.next_change_at
          ? t("colleges.nextChange", { date: formatDate(holder.next_change_at) })
          : t("colleges.changeFree")}
      </p>

      {isCompany && holder.can_manage && holder.members && (
        <div className="flex flex-wrap items-center gap-2">
          <Select value={designee} onValueChange={setDesignee}>
            <SelectTrigger className="w-64"><SelectValue placeholder={t("colleges.chooseMember")} /></SelectTrigger>
            <SelectContent>
              {holder.members.map((m) => (
                <SelectItem key={m.user_id} value={m.user_id}>{m.name ?? t("colleges.unnamedMember")}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            variant="outline"
            disabled={!designee || designee === holder.designated_user_id || designate.isPending}
            onClick={() => designate.mutate()}
          >
            {designate.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            {t("colleges.designate")}
          </Button>
        </div>
      )}

      {!holder.can_manage && <p className="text-xs text-muted-foreground italic">{t("colleges.readOnly")}</p>}

      {holder.can_manage && holder.shares === 0 && (
        <p className="text-sm text-muted-foreground">{t("colleges.errors.college_no_share")}</p>
      )}

      {holder.can_manage && holder.shares > 0 && !needsDesignee && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("colleges.searchPlaceholder")}
              className="pl-9"
              aria-label={t("colleges.searchPlaceholder")}
            />
          </div>
          <div className="max-h-72 overflow-y-auto rounded-lg border border-border divide-y divide-border">
            {visible.map((h) => {
              const checked = selected.includes(h.id);
              const full = !checked && selected.length >= MAX_COLLEGE_SEATS;
              return (
                <label key={h.id} className={`flex items-center gap-3 px-3 py-2 text-sm ${full ? "opacity-50" : "cursor-pointer"}`}>
                  <Checkbox checked={checked} disabled={full} onCheckedChange={(v) => toggle(h.id, v === true)} />
                  <span>{label(h)}</span>
                </label>
              );
            })}
            {visible.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">{t("colleges.noHouse")}</p>}
          </div>
          {problem && <p className="text-sm text-destructive">{t(`colleges.problem.${problem}`)}</p>}
          <Button disabled={!dirty || !!problem || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            {t("colleges.save")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Rien à l'écran pour qui n'est ni sociétaire, ni admin d'une organisation sociétaire, ni désigné·e. */
export function MyColleges() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { data: holders = [] } = useQuery({
    queryKey: [SEATS_KEY, user?.id],
    enabled: !!user,
    staleTime: 60_000,
    retry: false,
    queryFn: fetchMyCollegeSeats,
  });
  const manages = holders.some((h) => h.can_manage);
  const { data: houses = [] } = useHouses(manages);

  if (holders.length === 0) return null;

  return (
    <section className="space-y-4" aria-labelledby="my-colleges-title">
      <div className="space-y-1">
        <h2 id="my-colleges-title" className="font-display text-lg sm:text-xl font-semibold flex items-center gap-2">
          <Landmark className="h-5 w-5 text-primary" /> {t("colleges.title")}
        </h2>
        <p className="text-sm text-muted-foreground max-w-2xl">{t("colleges.intro")}</p>
      </div>
      {holders.map((h) => (
        <HolderCard key={h.company_id ?? "person"} holder={h} houses={houses} />
      ))}
    </section>
  );
}
