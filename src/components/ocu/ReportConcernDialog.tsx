import { useTranslation } from "react-i18next";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { sendNotifications } from "@/lib/sendNotifications";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  distributionId: string;
  questId: string;
  questTitle: string;
  distributionDate: string;
}

export function ReportConcernDialog({
  open, onOpenChange, distributionId, questId, questTitle, distributionDate,
}: Props) {
  const { t } = useTranslation();
  const currentUser = useCurrentUser();
  const { toast } = useToast();
  const [reason, setReason] = useState("");
  const [severity, setSeverity] = useState("low");
  const [currency, setCurrency] = useState("both");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (reason.trim().length < 30) {
      toast({ title: t("uiReportConcernDialog.pleaseDescribeYourConcernInAt"), variant: "destructive" });
      return;
    }
    setSubmitting(true);

    // 1. Insert report
    await supabase.from("distribution_unfairness_reports" as any).insert({
      distribution_id: distributionId,
      quest_id: questId,
      reporter_user_id: currentUser.id,
      reason: reason.trim(),
      severity,
      currency,
      status: "open",
    });

    // 2. Flag the distribution
    await supabase.from("quest_distributions" as any)
      .update({ flagged: true })
      .eq("id", distributionId);

    // 3. Notify superadmins
    const { data: superadmins } = await supabase
      .from("user_roles" as any)
      .select("user_id")
      .eq("role", "superadmin");

    await sendNotifications(((superadmins ?? []) as any[]).map((sa) => ({
      user_id: sa.user_id,
      type: "distribution_concern",
      title: `Distribution concern: Quest "${questTitle}" — ${severity} — ${new Date(distributionDate).toLocaleDateString()}`,
      deep_link_url: `/admin/economy/distribution-concerns`,
      related_entity_type: "QUEST",
      related_entity_id: questId,
    })));

    toast({ title: t("uiReportConcernDialog.concernSubmitted"), description: t("uiReportConcernDialog.yourReportHasBeenSentConfidentially") });
    setSubmitting(false);
    setReason("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("uiReportConcernDialog.reportADistributionConcern")}</DialogTitle>
          <DialogDescription>
            {t("uiReportConcernDialog.quest")} {questTitle} {t("uiReportConcernDialog.distribution")} {new Date(distributionDate).toLocaleDateString()}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-1 block">{t("uiReportConcernDialog.describeYourConcern")}</label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("uiReportConcernDialog.whatSeemsUnfairAboutThisDistribution")}
              rows={4}
            />
            <p className="text-[10px] text-muted-foreground mt-1">{reason.length}/30 min characters</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium mb-1 block">{t("uiReportConcernDialog.severity")}</label>
              <Select value={severity} onValueChange={setSeverity}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">{t("uiReportConcernDialog.low")}</SelectItem>
                  <SelectItem value="medium">{t("uiReportConcernDialog.medium")}</SelectItem>
                  <SelectItem value="high">{t("uiReportConcernDialog.high")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">{t("uiReportConcernDialog.currencyAffected")}</label>
              <Select value={currency} onValueChange={setCurrency}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="coins">{t("uiReportConcernDialog.coins")}</SelectItem>
                  <SelectItem value="ctg">🌱 $CTG</SelectItem>
                  <SelectItem value="both">{t("uiReportConcernDialog.both")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <p className="text-[10px] text-muted-foreground border-t border-border pt-2">
            {t("uiReportConcernDialog.yourReportIsConfidentialQuestAdmins")}
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>{t("uiReportConcernDialog.cancel")}</Button>
          <Button onClick={handleSubmit} disabled={submitting || reason.trim().length < 30}>
            {submitting && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
            {t("uiReportConcernDialog.submitPrivatelyToPlatformAdmins")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
