import { useState, type ElementType } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { formatDistanceToNow } from "date-fns";
import { enUS, fr } from "date-fns/locale";
import {
  Building2, CalendarCheck, ChevronDown, ChevronUp, CircleDot, Compass, GraduationCap, Heart, Landmark,
  MapPin, MessageSquare, Network, Rss, Shield, Sparkles, Star, UserPlus,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { postExcerpt } from "@/lib/homeActivity";
import { deletedAccountLabel } from "@/lib/deletedAccount";
import { filActionKey, filEntityKey, filPlaceLink, filTargetLink, type FilItem } from "@/lib/filStream";

const ACTION_ICONS: Record<string, { icon: ElementType; color: string }> = {
  guild_joined: { icon: Shield, color: "text-emerald-500" },
  company_joined: { icon: Building2, color: "text-blue-500" },
  pod_joined: { icon: CircleDot, color: "text-violet-500" },
  quest_joined: { icon: Compass, color: "text-amber-500" },
  quest_highlighted: { icon: Star, color: "text-yellow-500" },
  followed: { icon: UserPlus, color: "text-pink-500" },
  post_upvoted: { icon: Heart, color: "text-rose-500" },
  comment_created: { icon: MessageSquare, color: "text-sky-500" },
  course_enrolled: { icon: GraduationCap, color: "text-indigo-500" },
  event_registered: { icon: CalendarCheck, color: "text-teal-500" },
  quest_funded: { icon: Compass, color: "text-emerald-600" },
};

const ENTITY_ICONS: Record<string, ElementType> = { place: MapPin, network: Network, company: Landmark, guild: Shield };

const clip = (text: string, max = 70) => (text.length > max ? `${text.slice(0, max)}…` : text);
/** Retire la syntaxe de mention @[Nom](type:id) d'un extrait. */
const plain = (text: string) => text.replace(/@\[([^\]]+)\]\([^)]+\)/g, "$1");

function useAgo() {
  const { i18n } = useTranslation();
  const locale = i18n.language?.startsWith("fr") ? fr : enUS;
  return (date: string) => formatDistanceToNow(new Date(date), { addSuffix: true, locale });
}

function Actor({ item }: { item: FilItem }) {
  const { t } = useTranslation();
  // Un acteur sans nom n'a plus de profil (profiles.name est obligatoire) : c'est un compte supprimé.
  const name = item.actor_name || (item.actor_id ? deletedAccountLabel(t) : t("fil.someone"));
  return item.actor_id
    ? <Link to={`/users/${item.actor_id}`} className="font-medium transition-colors hover:text-primary">{name}</Link>
    : <span className="font-medium">{name}</span>;
}

function ActorAvatar({ item, size = "h-7 w-7" }: { item: FilItem; size?: string }) {
  if (!item.actor_id) return null;
  return (
    <Link to={`/users/${item.actor_id}`} className="shrink-0">
      <Avatar className={size}>
        <AvatarImage src={item.actor_avatar || undefined} />
        <AvatarFallback className="text-[10px]">{item.actor_name?.[0]?.toUpperCase() || "?"}</AvatarFallback>
      </Avatar>
    </Link>
  );
}

function Target({ item }: { item: FilItem }) {
  const { t } = useTranslation();
  const href = filTargetLink(item);
  const type = (item.target_type ?? "").toLowerCase();
  const label = item.target_name ? clip(plain(item.target_name)) : type === "post" ? t("fil.aPost") : null;
  if (!label) return null;
  return href
    ? <Link to={href} className="font-medium transition-colors hover:text-primary">{label}</Link>
    : <span className="font-medium">{label}</span>;
}

/** Une interaction : « Alice a rejoint la guilde Oasis », avec l'extrait d'un commentaire. */
export function FilInteractionRow({ item }: { item: FilItem }) {
  const { t } = useTranslation();
  const ago = useAgo();
  const cfg = (item.action && ACTION_ICONS[item.action]) || { icon: Rss, color: "text-muted-foreground" };
  const Icon = cfg.icon;
  const place = item.place_name && item.place_type !== (item.target_type ?? "").toUpperCase() ? item.place_name : null;
  const placeHref = place ? filPlaceLink(item) : null;
  return (
    <div className="flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-muted/40">
      <div className={`mt-0.5 shrink-0 rounded-full bg-muted/60 p-1.5 ${cfg.color}`}><Icon className="h-3.5 w-3.5" /></div>
      <div className="min-w-0 flex-1">
        <p className="text-sm leading-snug">
          <Actor item={item} /> <span className="text-muted-foreground">{t(filActionKey(item))}</span> <Target item={item} />
          {place && (
            <span className="text-muted-foreground">
              {" "}{t("fil.inPlace")}{" "}
              {placeHref ? <Link to={placeHref} className="hover:text-primary">{clip(place, 50)}</Link> : clip(place, 50)}
            </span>
          )}
        </p>
        {item.excerpt && item.action === "comment_created" && (
          <p className="mt-1 line-clamp-2 border-l-2 border-border pl-2 text-xs text-muted-foreground">{postExcerpt(plain(item.excerpt), 200)}</p>
        )}
        <span className="text-[10px] text-muted-foreground">{ago(item.created_at)}</span>
      </div>
      <ActorAvatar item={item} />
    </div>
  );
}

/** Une nouvelle quête, de la guilde où elle est née. */
export function FilNewQuestCard({ item }: { item: FilItem }) {
  const { t } = useTranslation();
  const ago = useAgo();
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Compass className="h-4 w-4 shrink-0 text-amber-500" />
        <p className="min-w-0 flex-1 truncate">
          {item.actor_id ? <><Actor item={item} /> {t("fil.newQuest.by")}</> : t("fil.newQuest.label")}
          {item.place_name && item.place_id && (
            <> {t("fil.inPlace")} <Link to={`/guilds/${item.place_id}`} className="font-medium text-foreground/80 hover:underline">{item.place_name}</Link></>
          )}
          {" · "}{ago(item.created_at)}
        </p>
      </div>
      <Link to={`/quests/${item.item_id}`} className="mt-2 flex gap-3 group">
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-sm font-semibold leading-snug group-hover:text-primary">{item.title}</h3>
          {item.excerpt && <p className="mt-1 line-clamp-3 text-sm text-foreground/80">{postExcerpt(item.excerpt, 260)}</p>}
        </div>
        {item.image_url && <img src={item.image_url} alt="" loading="lazy" className="h-16 w-24 shrink-0 rounded-md object-cover" />}
      </Link>
    </div>
  );
}

/** L'arrivée d'une structure : guilde, lieu, réseau ou organisation (pages importées comprises). */
export function FilNewEntityCard({ item }: { item: FilItem }) {
  const { t } = useTranslation();
  const ago = useAgo();
  const Icon = ENTITY_ICONS[item.action ?? "guild"] ?? Shield;
  const href = item.target_type === "company" ? `/companies/${item.item_id}` : `/guilds/${item.item_id}`;
  return (
    <Link to={href} className="flex items-start gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/30">
      <Avatar className="h-10 w-10 rounded-lg">
        {item.image_url && <AvatarImage src={item.image_url} alt="" className="object-cover" />}
        <AvatarFallback className="rounded-lg"><Icon className="h-4 w-4 text-muted-foreground" /></AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1 text-xs text-primary"><Sparkles className="h-3 w-3" />{t(filEntityKey(item.action))}</p>
        <h3 className="truncate text-sm font-semibold">{item.title}</h3>
        {item.excerpt && <p className="line-clamp-2 text-xs text-muted-foreground">{postExcerpt(item.excerpt, 180)}</p>}
        <p className="mt-0.5 text-[10px] text-muted-foreground">
          {item.actor_name ? t("fil.newEntity.by", { name: item.actor_name }) + " · " : ""}{ago(item.created_at)}
        </p>
      </div>
    </Link>
  );
}

/** Une suite de lignes semblables, repliée : « Alice a suivi 5 personnes », « 12 nouvelles structures ». */
export function FilGroupRow({ groupKind, items, renderItem }: { groupKind: string; items: FilItem[]; renderItem: (item: FilItem) => JSX.Element }) {
  const { t } = useTranslation();
  const ago = useAgo();
  const [open, setOpen] = useState(false);
  const first = items[0];
  const isInteraction = first.kind === "interaction";
  const cfg = isInteraction ? (first.action && ACTION_ICONS[first.action]) || { icon: Rss, color: "text-muted-foreground" }
    : { icon: first.kind === "new_quest" ? Compass : Sparkles, color: "text-primary" };
  const Icon = cfg.icon;
  return (
    <div className="rounded-lg">
      <div className="flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-muted/40">
        <div className={`mt-0.5 shrink-0 rounded-full bg-muted/60 p-1.5 ${cfg.color}`}><Icon className="h-3.5 w-3.5" /></div>
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug">
            {isInteraction && <><Actor item={first} />{" "}</>}
            <span className={isInteraction ? "text-muted-foreground" : "font-medium"}>
              {t(`fil.group.${groupKind}`, { count: items.length, defaultValue: t("fil.group.other", { count: items.length }) })}
            </span>
            {first.kind === "new_quest" && first.place_name && <span className="text-muted-foreground"> {t("fil.inPlace")} {first.place_name}</span>}
          </p>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="mt-0.5 inline-flex items-center gap-1 rounded-sm text-xs font-medium text-primary hover:underline focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            {open ? t("fil.group.hide") : t("fil.group.show", { count: items.length })}
          </button>
          <span className="ml-2 text-[10px] text-muted-foreground">{ago(first.created_at)}</span>
        </div>
        {isInteraction && <ActorAvatar item={first} />}
      </div>
      {open && <div className="ml-6 space-y-2 border-l border-border pl-3">{items.map((item) => <div key={item.item_key}>{renderItem(item)}</div>)}</div>}
    </div>
  );
}
