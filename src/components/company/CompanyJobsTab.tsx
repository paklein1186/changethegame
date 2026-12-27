import i18n from "@/i18n/config";
import { useState, useRef } from "react";
import { compressImage } from "@/lib/compressImage";
import { Plus, Briefcase, MapPin, FileText, Upload, Trash2, ExternalLink, Link as LinkIcon, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useJobPositionsForCompany, useCreateJobPosition, useDeleteJobPosition } from "@/hooks/useJobPositions";
import { useTopics, useTerritories } from "@/hooks/useSupabaseData";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { formatDistanceToNow } from "date-fns";
import { useTranslation } from "react-i18next";
import { translateTopicName } from "@/lib/entityLabels";
import { Link } from "react-router-dom";
import { structureNeedPath } from "@/lib/structureNeeds";

const CONTRACT_TYPES = [
  { value: "full-time", get label() { return i18n.t("uiCompanyJobsTab.fullTime"); } },
  { value: "part-time", get label() { return i18n.t("uiCompanyJobsTab.partTime"); } },
  { value: "contract", get label() { return i18n.t("uiCompanyJobsTab.contract"); } },
  { value: "freelance", get label() { return i18n.t("uiCompanyJobsTab.freelance"); } },
  { value: "internship", get label() { return i18n.t("uiCompanyJobsTab.internship"); } },
  { value: "volunteer", get label() { return i18n.t("uiCompanyJobsTab.volunteer"); } },
];

const REMOTE_POLICIES = [
  { value: "on-site", get label() { return i18n.t("uiCompanyJobsTab.onSite"); } },
  { value: "remote", get label() { return i18n.t("uiCompanyJobsTab.remote"); } },
  { value: "hybrid", get label() { return i18n.t("uiCompanyJobsTab.hybrid"); } },
];

interface Props {
  companyId: string;
  isAdmin: boolean;
}

export function CompanyJobsTab({ companyId, isAdmin }: Props) {
  const { t } = useTranslation();
  const { data: jobs = [], isLoading } = useJobPositionsForCompany(companyId);
  const { data: allTopics = [] } = useTopics();
  const { data: allTerritories = [] } = useTerritories();
  const createJob = useCreateJobPosition();
  const deleteJob = useDeleteJobPosition();
  const currentUser = useCurrentUser();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"file" | "details">("file");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [contractType, setContractType] = useState("full-time");
  const [remotePolicy, setRemotePolicy] = useState("on-site");
  const [locationText, setLocationText] = useState("");
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [selectedTerritories, setSelectedTerritories] = useState<string[]>([]);
  const [docUrl, setDocUrl] = useState<string | undefined>();
  const [docName, setDocName] = useState<string | undefined>();
  const [uploading, setUploading] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const resetForm = () => {
    setStep("file");
    setTitle(""); setDescription(""); setContractType("full-time");
    setRemotePolicy("on-site"); setLocationText("");
    setSelectedTopics([]); setSelectedTerritories([]);
    setDocUrl(undefined); setDocName(undefined);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    let file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    file = await compressImage(file);
    const safeName = file.name
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9._-]/g, "-");
    const userId = currentUser.id || "unknown";
    const path = `${userId}/jobs/${Date.now()}_${safeName}`;
    const { error } = await supabase.storage.from("entity-images").upload(path, file);
    if (error) {
      toast({ title: t("uiCompanyJobsTab.uploadFailed"), description: error.message, variant: "destructive" });
      setUploading(false);
      return;
    }
    const { data: pub } = supabase.storage.from("entity-images").getPublicUrl(path);
    setDocUrl(pub.publicUrl);
    setDocName(file.name);
    setUploading(false);
  };

  const handleUrlPaste = (url: string) => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setDocUrl(trimmed);
    setDocName(trimmed.split("/").pop() || "Link");
  };

  const extractJobInfo = async (fileUrl?: string, webUrl?: string) => {
    setExtracting(true);
    try {
      const { data, error } = await supabase.functions.invoke("extract-job-info", {
        body: { file_url: fileUrl, web_url: webUrl },
      });
      if (error) throw error;
      const ext = data?.extracted;
      if (ext) {
        if (ext.title) setTitle(ext.title);
        if (ext.description) setDescription(ext.description);
        if (ext.contract_type) setContractType(ext.contract_type);
        if (ext.remote_policy) setRemotePolicy(ext.remote_policy);
        if (ext.location) setLocationText(ext.location);
        toast({ title: t("uiCompanyJobsTab.infoExtracted"), description: t("uiCompanyJobsTab.reviewAndEditThePreFilled") });
      }
    } catch (e) {
      console.error("Extraction failed:", e);
      toast({ title: t("uiCompanyJobsTab.extractionFailed"), description: t("uiCompanyJobsTab.fillTheFormManually"), variant: "destructive" });
    } finally {
      setExtracting(false);
    }
  };

  const handleContinueToDetails = async () => {
    setStep("details");
    if (docUrl) {
      const isWebUrl = !docUrl.includes("/storage/") && !docUrl.includes("entity-images");
      await extractJobInfo(isWebUrl ? undefined : docUrl, isWebUrl ? docUrl : undefined);
    }
  };

  const handleCreate = async () => {
    if (!title.trim()) return;
    try {
      await createJob.mutateAsync({
        company_id: companyId,
        created_by_user_id: currentUser.id,
        title: title.trim(),
        description: description.trim() || undefined,
        contract_type: contractType,
        remote_policy: remotePolicy,
        location_text: locationText.trim() || undefined,
        document_url: docUrl,
        document_name: docName,
        topic_ids: selectedTopics,
        territory_ids: selectedTerritories,
      });
      toast({ title: t("uiCompanyJobsTab.jobPositionCreated") });
      resetForm();
      setOpen(false);
    } catch {
      toast({ title: t("uiCompanyJobsTab.errorCreatingJob"), variant: "destructive" });
    }
  };

  const toggleTopic = (id: string) =>
    setSelectedTopics(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]);
  const toggleTerritory = (id: string) =>
    setSelectedTerritories(prev => prev.includes(id) ? prev.filter(t => t !== id) : [...prev, id]);

  return (
    <div className="space-y-4">
      {isAdmin && (
        <Dialog open={open} onOpenChange={(v) => { if (!v) resetForm(); setOpen(v); }}>
          <DialogTrigger asChild>
            <Button size="sm"><Plus className="h-4 w-4 mr-1" /> {t("uiCompanyJobsTab.addJobPosition")}</Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
            <DialogHeader><DialogTitle className="flex items-center gap-2"><Briefcase className="h-5 w-5 text-primary" /> {t("uiCompanyJobsTab.addJobPosition")}</DialogTitle></DialogHeader>

            {/* Step 1: File upload */}
            {step === "file" && (
              <div className="space-y-4 mt-2">
                <p className="text-sm text-muted-foreground">{t("uiCompanyJobsTab.uploadAJobDescriptionDocumentOr")}</p>
                <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.txt" className="hidden" onChange={handleFileUpload} />
                {docUrl ? (
                  <div className="flex items-center gap-2 text-sm bg-muted rounded-lg p-3">
                    <FileText className="h-5 w-5 text-primary shrink-0" />
                    <span className="truncate flex-1 font-medium">{docName}</span>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => { setDocUrl(undefined); setDocName(undefined); }}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Button variant="outline" className="w-full h-20 flex-col gap-2" onClick={() => fileRef.current?.click()} disabled={uploading}>
                      <Upload className="h-5 w-5 text-muted-foreground" />
                      <span className="text-sm">{uploading ? t("uiCompanyJobsTab.uploading") : t("uiCompanyJobsTab.uploadDocumentPdfDoc")}</span>
                    </Button>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <div className="flex-1 h-px bg-border" />
                      <span>{t("commonText.or")}</span>
                      <div className="flex-1 h-px bg-border" />
                    </div>
                    <div className="flex gap-2">
                      <Input
                        placeholder={t("uiCompanyJobsTab.pasteAUrlToTheJob")}
                        className="text-sm"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleUrlPaste((e.target as HTMLInputElement).value);
                        }}
                      />
                      <Button variant="outline" size="icon" className="shrink-0" onClick={(e) => {
                        const input = (e.currentTarget as HTMLElement).previousElementSibling as HTMLInputElement;
                        if (input) handleUrlPaste(input.value);
                      }}>
                        <LinkIcon className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
                <Button size="sm" className="w-full" onClick={handleContinueToDetails} disabled={extracting}>
                  {docUrl ? (
                    <><Sparkles className="h-3.5 w-3.5 mr-1" /> {t("uiCompanyJobsTab.extractContinue")}</>
                  ) : t("uiCompanyJobsTab.skipFillManually")}
                </Button>
              </div>
            )}

            {/* Step 2: Details form */}
            {step === "details" && (
              <div className="space-y-4 mt-2">
                {extracting && (
                  <div className="flex items-center gap-2 text-sm text-primary bg-primary/10 rounded-lg p-3">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>{t("uiCompanyJobsTab.extractingJobInfoFromDocument")}</span>
                  </div>
                )}
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("uiCompanyJobsTab.title")}</label>
                  <Input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder={t("uiCompanyJobsTab.eGFrontendDeveloper")} />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("uiCompanyJobsTab.description")}</label>
                  <Textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} className="resize-none min-h-[100px]" placeholder={t("uiCompanyJobsTab.describeTheRole")} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-sm font-medium mb-1 block">{t("uiCompanyJobsTab.contractType")}</label>
                    <Select value={contractType} onValueChange={setContractType}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{CONTRACT_TYPES.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">{t("uiCompanyJobsTab.remotePolicy")}</label>
                    <Select value={remotePolicy} onValueChange={setRemotePolicy}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{REMOTE_POLICIES.map(r => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("uiCompanyJobsTab.location")}</label>
                  <Input value={locationText} onChange={e => setLocationText(e.target.value)} placeholder={t("uiCompanyJobsTab.eGParisFrance")} />
                </div>

                {docUrl && (
                  <div className="flex items-center gap-2 text-sm bg-muted rounded-lg p-2">
                    <FileText className="h-4 w-4 text-primary shrink-0" />
                    <span className="truncate flex-1 text-xs">{docName}</span>
                  </div>
                )}

                {/* Topics */}
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("uiCompanyJobsTab.topics")}</label>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {allTopics.map((t: any) => (
                      <Badge key={t.id} variant={selectedTopics.includes(t.id) ? "default" : "outline"} className="cursor-pointer text-xs" onClick={() => toggleTopic(t.id)}>
                        {t.name}
                      </Badge>
                    ))}
                  </div>
                </div>

                {/* Territories */}
                <div>
                  <label className="text-sm font-medium mb-1 block">{t("uiCompanyJobsTab.territories")}</label>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {allTerritories.map((t: any) => (
                      <Badge key={t.id} variant={selectedTerritories.includes(t.id) ? "default" : "outline"} className="cursor-pointer text-xs" onClick={() => toggleTerritory(t.id)}>
                        <MapPin className="h-3 w-3 mr-0.5" />{t.name}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => setStep("file")}>{t("uiCompanyJobsTab.back")}</Button>
                  <Button onClick={handleCreate} className="flex-1" disabled={!title.trim() || createJob.isPending}>
                    {createJob.isPending ? t("uiCompanyJobsTab.creating") : t("uiCompanyJobsTab.createJobPosition")}
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}

      {isLoading && <p className="text-muted-foreground text-sm">{t("uiCompanyJobsTab.loading")}</p>}

      {jobs.length === 0 && !isLoading && (
        <p className="text-muted-foreground text-sm">{t("uiCompanyJobsTab.noJobPositionsYet")}</p>
      )}

      <div className="grid gap-3">
        {jobs.map((job: any) => {
          const topics = (job.job_position_topics ?? []).map((jt: any) => jt.topics).filter(Boolean);
          const territories = (job.job_position_territories ?? []).map((jt: any) => jt.territories).filter(Boolean);
          return (
            <div key={job.id} className="rounded-xl border border-border bg-card p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="font-display font-semibold text-sm"><Link to={structureNeedPath(job.id)} className="hover:text-primary">{job.title}</Link></h4>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <Badge variant="secondary" className="text-xs capitalize">{job.contract_type}</Badge>
                    <Badge variant="outline" className="text-xs capitalize">{job.remote_policy}</Badge>
                    {job.location_text && (
                      <span className="text-xs text-muted-foreground flex items-center gap-0.5">
                        <MapPin className="h-3 w-3" />{job.location_text}
                      </span>
                    )}
                  </div>
                </div>
                {isAdmin && (
                  <Button
                    variant="ghost" size="icon" className="h-7 w-7 text-destructive"
                    onClick={() => deleteJob.mutate({ id: job.id, companyId })}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>

              {job.description && (
                <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3 whitespace-pre-line">{job.description}</p>
              )}

              <div className="flex flex-wrap gap-1">
                {topics.map((topic: any) => <Badge key={topic.id} variant="outline" className="text-[11px]">{translateTopicName(topic.name, t)}</Badge>)}
                {territories.map((t: any) => <Badge key={t.id} variant="outline" className="text-[11px]"><MapPin className="h-2.5 w-2.5 mr-0.5" />{t.name}</Badge>)}
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                <span>{t("uiCompanyJobsTab.posted")} {formatDistanceToNow(new Date(job.created_at), { addSuffix: true })}</span>
              {job.document_url && (
                  <a
                    href={job.document_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-primary hover:underline"
                    onClick={(e) => { window.open(job.document_url, "_blank", "noopener,noreferrer"); e.preventDefault(); }}
                  >
                    <FileText className="h-3 w-3" /> {job.document_name || t("uiCompanyJobsTab.document")} <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
