import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DestinationPostComposer } from "@/components/feed/DestinationPostComposer";
import type { PostDraftState } from "@/components/feed/PostComposer";

/**
 * Bouton « Poster » du Fil sur téléphone : le champ s'ouvre en plein écran (le clavier ne le recouvre pas) et se
 * ferme après la publication. Fermer sur un brouillon demande confirmation ; pendant l'envoi, rien ne se ferme.
 */
export function PostComposerSheet() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<PostDraftState>("empty");
  const [confirming, setConfirming] = useState(false);

  const close = useCallback(() => {
    setOpen(false);
    setConfirming(false);
    setDraft("empty");
  }, []);

  const onOpenChange = (next: boolean) => {
    if (next) setOpen(true);
    else if (draft === "draft") setConfirming(true);
    else if (draft === "empty") close();
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>
          <Button size="sm"><PenLine className="h-4 w-4 mr-1.5" />{t("fil.post.open")}</Button>
        </SheetTrigger>
        <SheetContent
          side="bottom"
          className="h-[100dvh] overflow-y-auto p-4 space-y-4"
          onInteractOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => {
            const field = (e.currentTarget as HTMLElement | null)?.querySelector("textarea");
            if (field) { e.preventDefault(); field.focus(); }
          }}
        >
          <SheetHeader className="pr-8 text-left">
            <SheetTitle>{t("fil.post.title")}</SheetTitle>
            <SheetDescription className="sr-only">{t("fil.post.description")}</SheetDescription>
          </SheetHeader>
          <DestinationPostComposer onPosted={close} onDraftChange={setDraft} />
        </SheetContent>
      </Sheet>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("fil.post.discardTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("fil.post.discardText")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("fil.post.keepWriting")}</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={close}>{t("fil.post.discard")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
