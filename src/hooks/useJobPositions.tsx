import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useJobPositionsForCompany(companyId: string | undefined) {
  return useQuery({
    queryKey: ["job-positions", "company", companyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("job_positions" as any)
        .select("*, job_position_topics(topic_id, topics:topic_id(id, name, slug)), job_position_territories(territory_id, territories:territory_id(id, name))")
        .eq("company_id", companyId!)
        .eq("is_active", true)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as any[];
    },
    enabled: !!companyId,
  });
}

/**
 * One need without a quest (`job_positions` row), for its page `/needs/<id>`. The read policy shows active rows to
 * everyone and closed ones to their author only; the page says when a need is no longer open.
 */
export function useJobPosition(id: string | undefined) {
  return useQuery({
    queryKey: ["job-positions", "one", id],
    enabled: !!id,
    queryFn: async () => {
      const { data: job, error } = await supabase
        .from("job_positions" as any)
        .select("*, companies:company_id(id, name, logo_url), job_position_territories(territory_id, territories:territory_id(id, name))")
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      if (!job) return null;
      const row = job as any;
      // No foreign key to profiles: the author's name is read apart (null when the reader may not see it).
      const { data: profile } = await supabase
        .from("profiles")
        .select("user_id, name, avatar_url")
        .eq("user_id", row.created_by_user_id)
        .maybeSingle();
      return { ...row, creator_name: profile?.name ?? null, creator_avatar: profile?.avatar_url ?? null };
    },
  });
}

export function useCreateJobPosition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      company_id?: string;
      created_by_user_id: string;
      title: string;
      description?: string;
      organization_name?: string;
      contract_type: string;
      location_text?: string;
      remote_policy?: string;
      salary_min?: number;
      salary_max?: number;
      salary_currency?: string;
      document_url?: string;
      document_name?: string;
      topic_ids?: string[];
      territory_ids?: string[];
    }) => {
      const { topic_ids, territory_ids, ...jobData } = params;
      const { data, error } = await supabase
        .from("job_positions" as any)
        .insert(jobData as any)
        .select()
        .single();
      if (error) throw error;

      const jobId = (data as any).id;

      if (topic_ids?.length) {
        const { error: topicErr } = await supabase
          .from("job_position_topics" as any)
          .insert(topic_ids.map(tid => ({ job_position_id: jobId, topic_id: tid })) as any);
        if (topicErr) throw topicErr;
      }

      if (territory_ids?.length) {
        const { error: terrErr } = await supabase
          .from("job_position_territories" as any)
          .insert(territory_ids.map(tid => ({ job_position_id: jobId, territory_id: tid })) as any);
        if (terrErr) throw terrErr;
      }

      return data;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["job-positions"] });
      qc.invalidateQueries({ queryKey: ["explore-needs"] });
      qc.invalidateQueries({ queryKey: ["explore-needs-territories"] });
    },
  });
}

export function useUpdateJobPosition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      id: string;
      company_id?: string;
      title: string;
      description?: string;
      organization_name?: string;
      contract_type: string;
      location_text?: string;
      remote_policy?: string;
      document_url?: string;
      document_name?: string;
      topic_ids?: string[];
      territory_ids?: string[];
    }) => {
      const { id, topic_ids, territory_ids, ...jobData } = params;
      const { error } = await supabase
        .from("job_positions" as any)
        .update(jobData as any)
        .eq("id", id);
      if (error) throw error;

      // Replace topics
      await supabase.from("job_position_topics" as any).delete().eq("job_position_id", id);
      if (topic_ids?.length) {
        const { error: topicErr } = await supabase
          .from("job_position_topics" as any)
          .insert(topic_ids.map(tid => ({ job_position_id: id, topic_id: tid })) as any);
        if (topicErr) throw topicErr;
      }

      // Replace territories
      await supabase.from("job_position_territories" as any).delete().eq("job_position_id", id);
      if (territory_ids?.length) {
        const { error: terrErr } = await supabase
          .from("job_position_territories" as any)
          .insert(territory_ids.map(tid => ({ job_position_id: id, territory_id: tid })) as any);
        if (terrErr) throw terrErr;
      }

      return params;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["job-positions"] });
      qc.invalidateQueries({ queryKey: ["explore-needs"] });
      qc.invalidateQueries({ queryKey: ["explore-needs-territories"] });
    },
  });
}

export function useDeleteJobPosition() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, companyId }: { id: string; companyId: string }) => {
      const { error } = await supabase
        .from("job_positions" as any)
        .update({ is_active: false } as any)
        .eq("id", id);
      if (error) throw error;
      return companyId;
    },
    onSuccess: (companyId) => {
      qc.invalidateQueries({ queryKey: ["job-positions"] });
      qc.invalidateQueries({ queryKey: ["explore-needs"] });
      qc.invalidateQueries({ queryKey: ["explore-needs-territories"] });
    },
  });
}
