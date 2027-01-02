export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      achievements: {
        Row: {
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          quest_id: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          quest_id?: string | null
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          quest_id?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "achievements_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      action_cards: {
        Row: {
          button_label: string | null
          completed_at: string | null
          conversation_id: string | null
          created_at: string
          depends_on: string[] | null
          description: string | null
          estimated_minutes: number | null
          id: string
          priority: string
          sort_order: number
          status: string
          subtitle: string | null
          title: string
          tool_call: string | null
          tool_params: Json | null
          trust_reward: number
          type: string
          unlock_condition: string | null
          user_id: string
          xp_reward: number
        }
        ComputedFields: never
        Insert: {
          button_label?: string | null
          completed_at?: string | null
          conversation_id?: string | null
          created_at?: string
          depends_on?: string[] | null
          description?: string | null
          estimated_minutes?: number | null
          id?: string
          priority?: string
          sort_order?: number
          status?: string
          subtitle?: string | null
          title: string
          tool_call?: string | null
          tool_params?: Json | null
          trust_reward?: number
          type: string
          unlock_condition?: string | null
          user_id: string
          xp_reward?: number
        }
        Update: {
          button_label?: string | null
          completed_at?: string | null
          conversation_id?: string | null
          created_at?: string
          depends_on?: string[] | null
          description?: string | null
          estimated_minutes?: number | null
          id?: string
          priority?: string
          sort_order?: number
          status?: string
          subtitle?: string | null
          title?: string
          tool_call?: string | null
          tool_params?: Json | null
          trust_reward?: number
          type?: string
          unlock_condition?: string | null
          user_id?: string
          xp_reward?: number
        }
        Relationships: [
          {
            foreignKeyName: "action_cards_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "pi_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_log: {
        Row: {
          action_type: string
          actor_user_id: string
          created_at: string
          id: string
          metadata: Json | null
          target_id: string | null
          target_name: string | null
          target_type: string | null
        }
        ComputedFields: never
        Insert: {
          action_type: string
          actor_user_id: string
          created_at?: string
          id?: string
          metadata?: Json | null
          target_id?: string | null
          target_name?: string | null
          target_type?: string | null
        }
        Update: {
          action_type?: string
          actor_user_id?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          target_id?: string | null
          target_name?: string | null
          target_type?: string | null
        }
        Relationships: []
      }
      actor_company_origins: {
        Row: {
          company_id: string
          created_at: string
          draft_id: string | null
          proposal_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          draft_id?: string | null
          proposal_id?: string | null
          user_id?: string | null
        }
        Update: {
          company_id?: string
          created_at?: string
          draft_id?: string | null
          proposal_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "actor_company_origins_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_access_consents: {
        Row: {
          agent_id: string
          consented_at: string
          revoked_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          consented_at?: string
          revoked_at?: string | null
          user_id: string
        }
        Update: {
          agent_id?: string
          consented_at?: string
          revoked_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_access_consents_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_billing_profiles: {
        Row: {
          agent_id: string
          auto_pause_over_limit: boolean
          created_at: string
          current_plan_id: string | null
          id: string
          is_active: boolean
          monthly_spend_limit: number | null
          payer_id: string
          payer_type: Database["public"]["Enums"]["billing_entity_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          auto_pause_over_limit?: boolean
          created_at?: string
          current_plan_id?: string | null
          id?: string
          is_active?: boolean
          monthly_spend_limit?: number | null
          payer_id: string
          payer_type?: Database["public"]["Enums"]["billing_entity_type"]
          updated_at?: string
        }
        Update: {
          agent_id?: string
          auto_pause_over_limit?: boolean
          created_at?: string
          current_plan_id?: string | null
          id?: string
          is_active?: boolean
          monthly_spend_limit?: number | null
          payer_id?: string
          payer_type?: Database["public"]["Enums"]["billing_entity_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_billing_profiles_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_billing_profiles_current_plan_id_fkey"
            columns: ["current_plan_id"]
            isOneToOne: false
            referencedRelation: "agent_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_conversations: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          messages: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          messages?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          messages?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_conversations_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_external_refs: {
        Row: {
          agent_id: string
          created_at: string
          entity_id: string
          entity_type: string
          external_id: string
          id: string
          masked_notified_at: string | null
          needs_quest_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          entity_id: string
          entity_type?: string
          external_id: string
          id?: string
          masked_notified_at?: string | null
          needs_quest_id?: string | null
        }
        Update: {
          agent_id?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          external_id?: string
          id?: string
          masked_notified_at?: string | null
          needs_quest_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_external_refs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_hires: {
        Row: {
          agent_id: string
          hired_at: string
          id: string
          last_used_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          hired_at?: string
          id?: string
          last_used_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          agent_id?: string
          hired_at?: string
          id?: string
          last_used_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_hires_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_plans: {
        Row: {
          code: string
          created_at: string
          id: string
          label: string
          monthly_price: number
          quota_json: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          label: string
          monthly_price?: number
          quota_json?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          label?: string
          monthly_price?: number
          quota_json?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      agent_secrets: {
        Row: {
          agent_id: string
          created_at: string
          llm_api_key: string | null
          webhook_secret: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          llm_api_key?: string | null
          webhook_secret?: string | null
        }
        Update: {
          agent_id?: string
          created_at?: string
          llm_api_key?: string | null
          webhook_secret?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_secrets_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_sync_runs: {
        Row: {
          agent_id: string
          created_at: string
          dry_run: boolean
          duration_ms: number | null
          id: string
          ok: boolean
          summary: NonNullable<Json>
          trigger: string
          triggered_by: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          dry_run?: boolean
          duration_ms?: number | null
          id?: string
          ok: boolean
          summary?: NonNullable<Json>
          trigger?: string
          triggered_by?: string | null
        }
        Update: {
          agent_id?: string
          created_at?: string
          dry_run?: boolean
          duration_ms?: number | null
          id?: string
          ok?: boolean
          summary?: NonNullable<Json>
          trigger?: string
          triggered_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_sync_runs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_territories: {
        Row: {
          agent_id: string
          territory_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          territory_id: string
        }
        Update: {
          agent_id?: string
          territory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_territories_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_territories_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_topics: {
        Row: {
          agent_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          topic_id: string
        }
        Update: {
          agent_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_topics_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_transactions: {
        Row: {
          agent_id: string
          amount: number
          coin_value: number
          coins_used: number
          created_at: string
          creator_share: number
          credits_used: number
          id: string
          platform_share: number
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          amount?: number
          coin_value?: number
          coins_used?: number
          created_at?: string
          creator_share?: number
          credits_used?: number
          id?: string
          platform_share?: number
          type: string
          user_id?: string | null
        }
        Update: {
          agent_id?: string
          amount?: number
          coin_value?: number
          coins_used?: number
          created_at?: string
          creator_share?: number
          credits_used?: number
          id?: string
          platform_share?: number
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_transactions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_trust_scores: {
        Row: {
          agent_id: string
          computed_at: string
          guild_endorsements: number
          history_score: number
          id: string
          owner_trust: number
          penalties: number
          total_score: number
          xp_level: number
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          computed_at?: string
          guild_endorsements?: number
          history_score?: number
          id?: string
          owner_trust?: number
          penalties?: number
          total_score?: number
          xp_level?: number
        }
        Update: {
          agent_id?: string
          computed_at?: string
          guild_endorsements?: number
          history_score?: number
          id?: string
          owner_trust?: number
          penalties?: number
          total_score?: number
          xp_level?: number
        }
        Relationships: [
          {
            foreignKeyName: "agent_trust_scores_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_usage_records: {
        Row: {
          action_type_id: string
          agent_id: string
          base_price: number
          billed_from_plan: boolean
          created_at: string
          creator_id: string
          creator_type: Database["public"]["Enums"]["billing_entity_type"]
          final_price: number
          id: string
          payer_id: string
          payer_type: Database["public"]["Enums"]["billing_entity_type"]
          resource_id: string | null
          resource_type: string | null
          sensitivity: Database["public"]["Enums"]["content_sensitivity"]
          sensitivity_multiplier: number
          trust_multiplier: number
          trust_score_at_action: number
          value_factor: number
          value_multiplier: number
          volume_multiplier: number
        }
        ComputedFields: never
        Insert: {
          action_type_id: string
          agent_id: string
          base_price?: number
          billed_from_plan?: boolean
          created_at?: string
          creator_id: string
          creator_type?: Database["public"]["Enums"]["billing_entity_type"]
          final_price?: number
          id?: string
          payer_id: string
          payer_type?: Database["public"]["Enums"]["billing_entity_type"]
          resource_id?: string | null
          resource_type?: string | null
          sensitivity?: Database["public"]["Enums"]["content_sensitivity"]
          sensitivity_multiplier?: number
          trust_multiplier?: number
          trust_score_at_action?: number
          value_factor?: number
          value_multiplier?: number
          volume_multiplier?: number
        }
        Update: {
          action_type_id?: string
          agent_id?: string
          base_price?: number
          billed_from_plan?: boolean
          created_at?: string
          creator_id?: string
          creator_type?: Database["public"]["Enums"]["billing_entity_type"]
          final_price?: number
          id?: string
          payer_id?: string
          payer_type?: Database["public"]["Enums"]["billing_entity_type"]
          resource_id?: string | null
          resource_type?: string | null
          sensitivity?: Database["public"]["Enums"]["content_sensitivity"]
          sensitivity_multiplier?: number
          trust_multiplier?: number
          trust_score_at_action?: number
          value_factor?: number
          value_multiplier?: number
          volume_multiplier?: number
        }
        Relationships: [
          {
            foreignKeyName: "agent_usage_records_action_type_id_fkey"
            columns: ["action_type_id"]
            isOneToOne: false
            referencedRelation: "monetized_action_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_usage_records_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      agents: {
        Row: {
          agent_source: string
          agent_user_id: string | null
          avatar_url: string | null
          billing_currency: string
          category: string
          cost_per_use: number
          created_at: string
          creator_user_id: string
          deep_price: number | null
          description: string | null
          external_llm_config: Json | null
          external_webhook_url: string | null
          free_calls_limit: number | null
          free_scope: string
          health_status: string
          hire_price: number
          id: string
          is_featured: boolean
          is_published: boolean
          last_health_check_at: string | null
          last_sync_at: string | null
          last_sync_summary: Json | null
          long_description: string | null
          name: string
          objects_cursor: string | null
          owner_id: string | null
          owner_type: string
          pricing_mode: string
          purpose: string | null
          skills: string[] | null
          sync_base_url: string | null
          sync_cursor: string | null
          sync_enabled: boolean
          system_prompt: string
          territory_id: string | null
          updated_at: string
          usage_count: number
          usage_price: number
          variables: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          agent_source?: string
          agent_user_id?: string | null
          avatar_url?: string | null
          billing_currency?: string
          category?: string
          cost_per_use?: number
          created_at?: string
          creator_user_id: string
          deep_price?: number | null
          description?: string | null
          external_llm_config?: Json | null
          external_webhook_url?: string | null
          free_calls_limit?: number | null
          free_scope?: string
          health_status?: string
          hire_price?: number
          id?: string
          is_featured?: boolean
          is_published?: boolean
          last_health_check_at?: string | null
          last_sync_at?: string | null
          last_sync_summary?: Json | null
          long_description?: string | null
          name: string
          objects_cursor?: string | null
          owner_id?: string | null
          owner_type?: string
          pricing_mode?: string
          purpose?: string | null
          skills?: string[] | null
          sync_base_url?: string | null
          sync_cursor?: string | null
          sync_enabled?: boolean
          system_prompt: string
          territory_id?: string | null
          updated_at?: string
          usage_count?: number
          usage_price?: number
          variables?: NonNullable<Json>
        }
        Update: {
          agent_source?: string
          agent_user_id?: string | null
          avatar_url?: string | null
          billing_currency?: string
          category?: string
          cost_per_use?: number
          created_at?: string
          creator_user_id?: string
          deep_price?: number | null
          description?: string | null
          external_llm_config?: Json | null
          external_webhook_url?: string | null
          free_calls_limit?: number | null
          free_scope?: string
          health_status?: string
          hire_price?: number
          id?: string
          is_featured?: boolean
          is_published?: boolean
          last_health_check_at?: string | null
          last_sync_at?: string | null
          last_sync_summary?: Json | null
          long_description?: string | null
          name?: string
          objects_cursor?: string | null
          owner_id?: string | null
          owner_type?: string
          pricing_mode?: string
          purpose?: string | null
          skills?: string[] | null
          sync_base_url?: string | null
          sync_cursor?: string | null
          sync_enabled?: boolean
          system_prompt?: string
          territory_id?: string | null
          updated_at?: string
          usage_count?: number
          usage_price?: number
          variables?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "agents_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      amendment_votes: {
        Row: {
          amendment_id: string
          id: string
          user_id: string
          vote: string
          voted_at: string
        }
        ComputedFields: never
        Insert: {
          amendment_id: string
          id?: string
          user_id: string
          vote?: string
          voted_at?: string
        }
        Update: {
          amendment_id?: string
          id?: string
          user_id?: string
          vote?: string
          voted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "amendment_votes_amendment_id_fkey"
            columns: ["amendment_id"]
            isOneToOne: false
            referencedRelation: "contract_amendments"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_messages: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          id: string
          role: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          role: string
          session_id: string
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          role?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_messages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "assistant_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_proposals: {
        Row: {
          applied_id: string | null
          assistant: string | null
          created_at: string
          decided_at: string | null
          expires_at: string
          guild_id: string | null
          id: string
          kind: string
          origin: string
          payload: NonNullable<Json>
          quest_id: string | null
          source: string | null
          source_visibility: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          applied_id?: string | null
          assistant?: string | null
          created_at?: string
          decided_at?: string | null
          expires_at?: string
          guild_id?: string | null
          id?: string
          kind: string
          origin?: string
          payload: NonNullable<Json>
          quest_id?: string | null
          source?: string | null
          source_visibility?: string
          status?: string
          user_id?: string
        }
        Update: {
          applied_id?: string | null
          assistant?: string | null
          created_at?: string
          decided_at?: string | null
          expires_at?: string
          guild_id?: string | null
          id?: string
          kind?: string
          origin?: string
          payload?: NonNullable<Json>
          quest_id?: string | null
          source?: string | null
          source_visibility?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_proposals_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_proposals_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_sessions: {
        Row: {
          context_id: string | null
          context_type: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          context_id?: string | null
          context_type: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          context_id?: string | null
          context_type?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      assistant_settings: {
        Row: {
          auto_internal: boolean
          auto_kinds: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auto_internal?: boolean
          auto_kinds?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          auto_internal?: boolean
          auto_kinds?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      assistant_watches: {
        Row: {
          active: boolean
          cadence: string
          created_at: string
          guild_id: string | null
          id: string
          label: string
          last_run_at: string | null
          last_run_note: string | null
          other_sources: string | null
          quest_ids: string[]
          sources: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          cadence?: string
          created_at?: string
          guild_id?: string | null
          id?: string
          label: string
          last_run_at?: string | null
          last_run_note?: string | null
          other_sources?: string | null
          quest_ids?: string[]
          sources?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Update: {
          active?: boolean
          cadence?: string
          created_at?: string
          guild_id?: string | null
          id?: string
          label?: string
          last_run_at?: string | null
          last_run_note?: string | null
          other_sources?: string | null
          quest_ids?: string[]
          sources?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_watches_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      attachment_upvotes: {
        Row: {
          attachment_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          attachment_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attachment_upvotes_attachment_id_fkey"
            columns: ["attachment_id"]
            isOneToOne: false
            referencedRelation: "attachments"
            referencedColumns: ["id"]
          },
        ]
      }
      attachments: {
        Row: {
          created_at: string
          file_name: string | null
          file_size: number | null
          file_url: string
          id: string
          mime_type: string | null
          target_id: string
          target_type: string
          title: string | null
          uploaded_by_user_id: string
          upvote_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          file_name?: string | null
          file_size?: number | null
          file_url: string
          id?: string
          mime_type?: string | null
          target_id: string
          target_type: string
          title?: string | null
          uploaded_by_user_id: string
          upvote_count?: number
        }
        Update: {
          created_at?: string
          file_name?: string | null
          file_size?: number | null
          file_url?: string
          id?: string
          mime_type?: string | null
          target_id?: string
          target_type?: string
          title?: string | null
          uploaded_by_user_id?: string
          upvote_count?: number
        }
        Relationships: []
      }
      availability_exceptions: {
        Row: {
          created_at: string
          date: string
          end_time: string | null
          id: string
          is_available: boolean
          provider_user_id: string
          start_time: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date: string
          end_time?: string | null
          id?: string
          is_available?: boolean
          provider_user_id: string
          start_time?: string | null
        }
        Update: {
          created_at?: string
          date?: string
          end_time?: string | null
          id?: string
          is_available?: boolean
          provider_user_id?: string
          start_time?: string | null
        }
        Relationships: []
      }
      availability_rules: {
        Row: {
          created_at: string
          end_time: string
          id: string
          is_active: boolean
          provider_user_id: string
          service_id: string | null
          start_time: string
          timezone: string
          updated_at: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_time: string
          id?: string
          is_active?: boolean
          provider_user_id: string
          service_id?: string | null
          start_time: string
          timezone?: string
          updated_at?: string
          weekday: number
        }
        Update: {
          created_at?: string
          end_time?: string
          id?: string
          is_active?: boolean
          provider_user_id?: string
          service_id?: string | null
          start_time?: string
          timezone?: string
          updated_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "availability_rules_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      biopoints_budgets: {
        Row: {
          allocated_by_user_id: string | null
          created_at: string
          evaluation_months: number
          health_threshold: number
          id: string
          is_active: boolean
          natural_system_id: string
          remaining_budget: number
          territory_id: string | null
          total_budget: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allocated_by_user_id?: string | null
          created_at?: string
          evaluation_months?: number
          health_threshold?: number
          id?: string
          is_active?: boolean
          natural_system_id: string
          remaining_budget?: number
          territory_id?: string | null
          total_budget?: number
          updated_at?: string
        }
        Update: {
          allocated_by_user_id?: string | null
          created_at?: string
          evaluation_months?: number
          health_threshold?: number
          id?: string
          is_active?: boolean
          natural_system_id?: string
          remaining_budget?: number
          territory_id?: string | null
          total_budget?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "biopoints_budgets_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biopoints_budgets_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      biopoints_transactions: {
        Row: {
          amount: number
          created_at: string
          id: string
          natural_system_id: string | null
          quest_id: string | null
          source: string | null
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          natural_system_id?: string | null
          quest_id?: string | null
          source?: string | null
          type: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          natural_system_id?: string | null
          quest_id?: string | null
          source?: string | null
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "biopoints_transactions_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
        ]
      }
      bioregion_members: {
        Row: {
          added_at: string
          bioregion_id: string
          id: string
          territory_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          bioregion_id: string
          id?: string
          territory_id: string
        }
        Update: {
          added_at?: string
          bioregion_id?: string
          id?: string
          territory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bioregion_members_bioregion_id_fkey"
            columns: ["bioregion_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bioregion_members_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          amount: number | null
          call_url: string | null
          company_id: string | null
          created_at: string
          currency: string | null
          deleted_at: string | null
          end_date_time: string | null
          id: string
          is_deleted: boolean
          notes: string | null
          payment_status: string | null
          platform_fee_cents: number | null
          platform_fee_rate: number | null
          provider_guild_id: string | null
          provider_user_id: string | null
          requested_date_time: string | null
          requester_id: string
          service_id: string
          start_date_time: string | null
          status: string
          stripe_checkout_session_id: string | null
          stripe_payment_intent_id: string | null
          topic_capability_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          call_url?: string | null
          company_id?: string | null
          created_at?: string
          currency?: string | null
          deleted_at?: string | null
          end_date_time?: string | null
          id?: string
          is_deleted?: boolean
          notes?: string | null
          payment_status?: string | null
          platform_fee_cents?: number | null
          platform_fee_rate?: number | null
          provider_guild_id?: string | null
          provider_user_id?: string | null
          requested_date_time?: string | null
          requester_id: string
          service_id: string
          start_date_time?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          topic_capability_id?: string | null
          updated_at?: string
        }
        Update: {
          amount?: number | null
          call_url?: string | null
          company_id?: string | null
          created_at?: string
          currency?: string | null
          deleted_at?: string | null
          end_date_time?: string | null
          id?: string
          is_deleted?: boolean
          notes?: string | null
          payment_status?: string | null
          platform_fee_cents?: number | null
          platform_fee_rate?: number | null
          provider_guild_id?: string | null
          provider_user_id?: string | null
          requested_date_time?: string | null
          requester_id?: string
          service_id?: string
          start_date_time?: string | null
          status?: string
          stripe_checkout_session_id?: string | null
          stripe_payment_intent_id?: string | null
          topic_capability_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_provider_guild_id_fkey"
            columns: ["provider_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_topic_capability_id_fkey"
            columns: ["topic_capability_id"]
            isOneToOne: false
            referencedRelation: "capabilities"
            referencedColumns: ["id"]
          },
        ]
      }
      broadcast_messages: {
        Row: {
          attachment_name: string | null
          attachment_url: string | null
          audience_segments: Json | null
          content: string
          created_at: string
          id: string
          link_url: string | null
          sender_conversation_id: string | null
          sender_entity_id: string | null
          sender_entity_type: string | null
          sender_label: string | null
          sender_user_id: string
          subject: string | null
          total_failed: number
          total_recipients: number
          total_sent: number
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string | null
          attachment_url?: string | null
          audience_segments?: Json | null
          content: string
          created_at?: string
          id?: string
          link_url?: string | null
          sender_conversation_id?: string | null
          sender_entity_id?: string | null
          sender_entity_type?: string | null
          sender_label?: string | null
          sender_user_id: string
          subject?: string | null
          total_failed?: number
          total_recipients?: number
          total_sent?: number
        }
        Update: {
          attachment_name?: string | null
          attachment_url?: string | null
          audience_segments?: Json | null
          content?: string
          created_at?: string
          id?: string
          link_url?: string | null
          sender_conversation_id?: string | null
          sender_entity_id?: string | null
          sender_entity_type?: string | null
          sender_label?: string | null
          sender_user_id?: string
          subject?: string | null
          total_failed?: number
          total_recipients?: number
          total_sent?: number
        }
        Relationships: [
          {
            foreignKeyName: "broadcast_messages_sender_conversation_id_fkey"
            columns: ["sender_conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      broadcast_recipients: {
        Row: {
          broadcast_id: string
          conversation_id: string | null
          created_at: string
          delivered_at: string | null
          id: string
          read_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          broadcast_id: string
          conversation_id?: string | null
          created_at?: string
          delivered_at?: string | null
          id?: string
          read_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          broadcast_id?: string
          conversation_id?: string | null
          created_at?: string
          delivered_at?: string | null
          id?: string
          read_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "broadcast_recipients_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "broadcast_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "broadcast_recipients_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_busy_events: {
        Row: {
          connection_id: string
          created_at: string
          end_at: string
          external_event_id: string | null
          id: string
          source_calendar_id: string | null
          source_calendar_name: string | null
          start_at: string
          summary: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          created_at?: string
          end_at: string
          external_event_id?: string | null
          id?: string
          source_calendar_id?: string | null
          source_calendar_name?: string | null
          start_at: string
          summary?: string | null
          user_id: string
        }
        Update: {
          connection_id?: string
          created_at?: string
          end_at?: string
          external_event_id?: string | null
          id?: string
          source_calendar_id?: string | null
          source_calendar_name?: string | null
          start_at?: string
          summary?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_busy_events_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "calendar_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_connections: {
        Row: {
          access_token: string
          calendar_id: string | null
          created_at: string
          id: string
          last_synced_at: string | null
          provider: string
          refresh_token: string | null
          sync_enabled: boolean
          sync_error: string | null
          token_expires_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          calendar_id?: string | null
          created_at?: string
          id?: string
          last_synced_at?: string | null
          provider: string
          refresh_token?: string | null
          sync_enabled?: boolean
          sync_error?: string | null
          token_expires_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          calendar_id?: string | null
          created_at?: string
          id?: string
          last_synced_at?: string | null
          provider?: string
          refresh_token?: string | null
          sync_enabled?: boolean
          sync_error?: string | null
          token_expires_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      calendar_subcalendar_preferences: {
        Row: {
          connection_id: string
          created_at: string
          id: string
          is_enabled: boolean
          source_calendar_id: string
          source_calendar_name: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connection_id: string
          created_at?: string
          id?: string
          is_enabled?: boolean
          source_calendar_id: string
          source_calendar_name?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          connection_id?: string
          created_at?: string
          id?: string
          is_enabled?: boolean
          source_calendar_id?: string
          source_calendar_name?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_subcalendar_preferences_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "calendar_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      capabilities: {
        Row: {
          category: string
          confidence: number
          created_at: string
          description: string | null
          description_i18n: NonNullable<Json>
          domain_id: string | null
          embedded_hash: string | null
          embedding: string | null
          evidence: NonNullable<Json>
          id: string
          is_domain: boolean
          label: string
          label_i18n: NonNullable<Json>
          merged_into: string | null
          own_service: boolean
          owner_id: string
          owner_type: string
          proposed_members: string[] | null
          sector_checked_at: string | null
          sector_confirmed: boolean
          sector_topic_id: string | null
          source: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          confidence?: number
          created_at?: string
          description?: string | null
          description_i18n?: NonNullable<Json>
          domain_id?: string | null
          embedded_hash?: string | null
          embedding?: string | null
          evidence?: NonNullable<Json>
          id?: string
          is_domain?: boolean
          label: string
          label_i18n?: NonNullable<Json>
          merged_into?: string | null
          own_service?: boolean
          owner_id: string
          owner_type: string
          proposed_members?: string[] | null
          sector_checked_at?: string | null
          sector_confirmed?: boolean
          sector_topic_id?: string | null
          source?: string
          status?: string
          updated_at?: string
        }
        Update: {
          category?: string
          confidence?: number
          created_at?: string
          description?: string | null
          description_i18n?: NonNullable<Json>
          domain_id?: string | null
          embedded_hash?: string | null
          embedding?: string | null
          evidence?: NonNullable<Json>
          id?: string
          is_domain?: boolean
          label?: string
          label_i18n?: NonNullable<Json>
          merged_into?: string | null
          own_service?: boolean
          owner_id?: string
          owner_type?: string
          proposed_members?: string[] | null
          sector_checked_at?: string | null
          sector_confirmed?: boolean
          sector_topic_id?: string | null
          source?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "capabilities_domain_id_fkey"
            columns: ["domain_id"]
            isOneToOne: false
            referencedRelation: "capabilities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "capabilities_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "capabilities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "capabilities_sector_topic_id_fkey"
            columns: ["sector_topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      capability_findings: {
        Row: {
          capability_id: string
          created_at: string
          id: string
          kind: string
          line: string
          line_i18n: NonNullable<Json>
          origin: string
          owner_id: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          capability_id: string
          created_at?: string
          id?: string
          kind: string
          line: string
          line_i18n?: NonNullable<Json>
          origin: string
          owner_id: string
          url?: string | null
        }
        Update: {
          capability_id?: string
          created_at?: string
          id?: string
          kind?: string
          line?: string
          line_i18n?: NonNullable<Json>
          origin?: string
          owner_id?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "capability_findings_capability_id_fkey"
            columns: ["capability_id"]
            isOneToOne: false
            referencedRelation: "capabilities"
            referencedColumns: ["id"]
          },
        ]
      }
      capability_inputs: {
        Row: {
          cv_text: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cv_text?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          cv_text?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      capability_runs: {
        Row: {
          evidence_hash: string
          inferred_at: string
          owner_id: string
          owner_type: string
        }
        ComputedFields: never
        Insert: {
          evidence_hash: string
          inferred_at?: string
          owner_id: string
          owner_type: string
        }
        Update: {
          evidence_hash?: string
          inferred_at?: string
          owner_id?: string
          owner_type?: string
        }
        Relationships: []
      }
      capability_sector_notes: {
        Row: {
          description: string
          description_i18n: NonNullable<Json>
          owner_id: string
          owner_type: string
          source: string
          status: string
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          description: string
          description_i18n?: NonNullable<Json>
          owner_id: string
          owner_type: string
          source?: string
          status?: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          description?: string
          description_i18n?: NonNullable<Json>
          owner_id?: string
          owner_type?: string
          source?: string
          status?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "capability_sector_notes_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      coin_transactions: {
        Row: {
          amount: number
          created_at: string
          fiat_backing_amount: number | null
          fiat_currency: string | null
          id: string
          idempotency_key: string | null
          quest_id: string | null
          related_entity_id: string | null
          related_entity_type: string | null
          source: string | null
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          fiat_backing_amount?: number | null
          fiat_currency?: string | null
          id?: string
          idempotency_key?: string | null
          quest_id?: string | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          source?: string | null
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          fiat_backing_amount?: number | null
          fiat_currency?: string | null
          id?: string
          idempotency_key?: string | null
          quest_id?: string | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          source?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      coin_withdrawal_requests: {
        Row: {
          admin_note: string | null
          amount_fiat: number
          amount_tokens: number
          completed_at: string | null
          created_at: string
          currency: string
          id: string
          manual_resolved_at: string | null
          manual_resolved_by: string | null
          processed_at: string | null
          refunded_at: string | null
          reserved_at: string | null
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          status: string
          stripe_connect_account_id: string | null
          stripe_transfer_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          amount_fiat: number
          amount_tokens: number
          completed_at?: string | null
          created_at?: string
          currency?: string
          id?: string
          manual_resolved_at?: string | null
          manual_resolved_by?: string | null
          processed_at?: string | null
          refunded_at?: string | null
          reserved_at?: string | null
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
          stripe_connect_account_id?: string | null
          stripe_transfer_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          amount_fiat?: number
          amount_tokens?: number
          completed_at?: string | null
          created_at?: string
          currency?: string
          id?: string
          manual_resolved_at?: string | null
          manual_resolved_by?: string | null
          processed_at?: string | null
          refunded_at?: string | null
          reserved_at?: string | null
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
          stripe_connect_account_id?: string | null
          stripe_transfer_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      college_seats: {
        Row: {
          chosen_at: string
          end_reason: string | null
          ended_at: string | null
          holder_company_id: string | null
          holder_user_id: string | null
          holding_id: string | null
          id: string
          seat_user_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          chosen_at?: string
          end_reason?: string | null
          ended_at?: string | null
          holder_company_id?: string | null
          holder_user_id?: string | null
          holding_id?: string | null
          id?: string
          seat_user_id: string
          topic_id: string
        }
        Update: {
          chosen_at?: string
          end_reason?: string | null
          ended_at?: string | null
          holder_company_id?: string | null
          holder_user_id?: string | null
          holding_id?: string | null
          id?: string
          seat_user_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "college_seats_holder_company_id_fkey"
            columns: ["holder_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "college_seats_holding_id_fkey"
            columns: ["holding_id"]
            isOneToOne: false
            referencedRelation: "shareholdings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "college_seats_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      comment_mentions: {
        Row: {
          comment_id: string
          created_at: string
          id: string
          mentioned_user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          id?: string
          mentioned_user_id: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          id?: string
          mentioned_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_mentions_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
        ]
      }
      comment_upvotes: {
        Row: {
          comment_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          comment_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comment_upvotes_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          author_id: string
          content: string
          created_at: string
          deleted_at: string | null
          id: string
          image_url: string | null
          is_deleted: boolean
          parent_id: string | null
          target_id: string
          target_type: string
          upvote_count: number
        }
        ComputedFields: never
        Insert: {
          author_id: string
          content: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          parent_id?: string | null
          target_id: string
          target_type: string
          upvote_count?: number
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          parent_id?: string | null
          target_id?: string
          target_type?: string
          upvote_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_rules: {
        Row: {
          commission_percentage: number
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          max_amount: number | null
          min_amount: number
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          commission_percentage: number
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          max_amount?: number | null
          min_amount?: number
          sort_order?: number
          updated_at?: string
        }
        Update: {
          commission_percentage?: number
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          max_amount?: number | null
          min_amount?: number
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      commons_pulse_history: {
        Row: {
          distributed_at: string | null
          id: string
          recipients_count: number
          total_distributed: number
          triggered_by_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          distributed_at?: string | null
          id?: string
          recipients_count?: number
          total_distributed?: number
          triggered_by_user_id?: string | null
        }
        Update: {
          distributed_at?: string | null
          id?: string
          recipients_count?: number
          total_distributed?: number
          triggered_by_user_id?: string | null
        }
        Relationships: []
      }
      companies: {
        Row: {
          added_by_guild_id: string | null
          allow_agent_crawling: boolean
          allow_agent_subscription: boolean
          awaiting_claim: boolean
          banner_url: string | null
          coins_balance: number
          collaboration_interests: string[] | null
          contact_user_id: string | null
          converted_to_guild_id: string | null
          created_at: string
          credits_balance: number
          deleted_at: string | null
          description: string | null
          featured_order: number | null
          feedpoint_default_guilds: boolean
          feedpoint_default_partner_entities: boolean
          feedpoint_default_posts: boolean
          feedpoint_default_quests: boolean
          feedpoint_default_services: boolean
          id: string
          instagram_url: string | null
          is_deleted: boolean
          is_verified: boolean | null
          linkedin_url: string | null
          logo_url: string | null
          merged_into_id: string | null
          mission_statement: string | null
          name: string
          org_type: string | null
          public_visibility: string
          registration_number: string | null
          scale_category: string | null
          sector: string | null
          size: string | null
          twitter_url: string | null
          universe_visibility: string
          updated_at: string
          value_factor: number
          web_scopes: string[]
          web_tags: string[]
          web_visibility_override: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          added_by_guild_id?: string | null
          allow_agent_crawling?: boolean
          allow_agent_subscription?: boolean
          awaiting_claim?: boolean
          banner_url?: string | null
          coins_balance?: number
          collaboration_interests?: string[] | null
          contact_user_id?: string | null
          converted_to_guild_id?: string | null
          created_at?: string
          credits_balance?: number
          deleted_at?: string | null
          description?: string | null
          featured_order?: number | null
          feedpoint_default_guilds?: boolean
          feedpoint_default_partner_entities?: boolean
          feedpoint_default_posts?: boolean
          feedpoint_default_quests?: boolean
          feedpoint_default_services?: boolean
          id?: string
          instagram_url?: string | null
          is_deleted?: boolean
          is_verified?: boolean | null
          linkedin_url?: string | null
          logo_url?: string | null
          merged_into_id?: string | null
          mission_statement?: string | null
          name: string
          org_type?: string | null
          public_visibility?: string
          registration_number?: string | null
          scale_category?: string | null
          sector?: string | null
          size?: string | null
          twitter_url?: string | null
          universe_visibility?: string
          updated_at?: string
          value_factor?: number
          web_scopes?: string[]
          web_tags?: string[]
          web_visibility_override?: string
          website_url?: string | null
        }
        Update: {
          added_by_guild_id?: string | null
          allow_agent_crawling?: boolean
          allow_agent_subscription?: boolean
          awaiting_claim?: boolean
          banner_url?: string | null
          coins_balance?: number
          collaboration_interests?: string[] | null
          contact_user_id?: string | null
          converted_to_guild_id?: string | null
          created_at?: string
          credits_balance?: number
          deleted_at?: string | null
          description?: string | null
          featured_order?: number | null
          feedpoint_default_guilds?: boolean
          feedpoint_default_partner_entities?: boolean
          feedpoint_default_posts?: boolean
          feedpoint_default_quests?: boolean
          feedpoint_default_services?: boolean
          id?: string
          instagram_url?: string | null
          is_deleted?: boolean
          is_verified?: boolean | null
          linkedin_url?: string | null
          logo_url?: string | null
          merged_into_id?: string | null
          mission_statement?: string | null
          name?: string
          org_type?: string | null
          public_visibility?: string
          registration_number?: string | null
          scale_category?: string | null
          sector?: string | null
          size?: string | null
          twitter_url?: string | null
          universe_visibility?: string
          updated_at?: string
          value_factor?: number
          web_scopes?: string[]
          web_tags?: string[]
          web_visibility_override?: string
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "companies_added_by_guild_id_fkey"
            columns: ["added_by_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_converted_to_guild_id_fkey"
            columns: ["converted_to_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "companies_merged_into_id_fkey"
            columns: ["merged_into_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_applications: {
        Row: {
          admin_note: string | null
          answers: Json | null
          applicant_user_id: string
          company_id: string
          created_at: string
          id: string
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          status: Database["public"]["Enums"]["guild_application_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          answers?: Json | null
          applicant_user_id: string
          company_id: string
          created_at?: string
          id?: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: Database["public"]["Enums"]["guild_application_status"]
          updated_at?: string
        }
        Update: {
          admin_note?: string | null
          answers?: Json | null
          applicant_user_id?: string
          company_id?: string
          created_at?: string
          id?: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: Database["public"]["Enums"]["guild_application_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_applications_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_claim_requests: {
        Row: {
          company_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          message: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          message?: string | null
          status?: string
          user_id: string
        }
        Update: {
          company_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          message?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_claim_requests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_guild_conversions: {
        Row: {
          company_id: string
          company_name: string | null
          converted_at: string
          converted_by: string | null
          counts: NonNullable<Json>
          guild_id: string
          guild_kind: string | null
          id: string
          members: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          company_id: string
          company_name?: string | null
          converted_at?: string
          converted_by?: string | null
          counts?: NonNullable<Json>
          guild_id: string
          guild_kind?: string | null
          id?: string
          members?: NonNullable<Json>
        }
        Update: {
          company_id?: string
          company_name?: string | null
          converted_at?: string
          converted_by?: string | null
          counts?: NonNullable<Json>
          guild_id?: string
          guild_kind?: string | null
          id?: string
          members?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "company_guild_conversions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_guild_conversions_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      company_members: {
        Row: {
          company_id: string
          id: string
          joined_at: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          id?: string
          joined_at?: string
          role?: string
          user_id: string
        }
        Update: {
          company_id?: string
          id?: string
          joined_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_members_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_merges: {
        Row: {
          counts: NonNullable<Json>
          dropped_company_id: string
          dropped_name: string | null
          id: string
          kept_company_id: string
          merged_at: string
          merged_by: string | null
        }
        ComputedFields: never
        Insert: {
          counts?: NonNullable<Json>
          dropped_company_id: string
          dropped_name?: string | null
          id?: string
          kept_company_id: string
          merged_at?: string
          merged_by?: string | null
        }
        Update: {
          counts?: NonNullable<Json>
          dropped_company_id?: string
          dropped_name?: string | null
          id?: string
          kept_company_id?: string
          merged_at?: string
          merged_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_merges_dropped_company_id_fkey"
            columns: ["dropped_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_merges_kept_company_id_fkey"
            columns: ["kept_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_service_visibility: {
        Row: {
          company_id: string
          created_at: string
          id: string
          is_visible: boolean
          service_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          id?: string
          is_visible?: boolean
          service_id: string
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          id?: string
          is_visible?: boolean
          service_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_service_visibility_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_service_visibility_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      company_site_readings: {
        Row: {
          company_id: string
          filled: string[]
          read_at: string | null
          requested_at: string
          requested_by: string | null
          website_url: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          filled?: string[]
          read_at?: string | null
          requested_at?: string
          requested_by?: string | null
          website_url: string
        }
        Update: {
          company_id?: string
          filled?: string[]
          read_at?: string | null
          requested_at?: string
          requested_by?: string | null
          website_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_site_readings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      company_stewardships: {
        Row: {
          company_id: string
          previous_awaiting_claim: boolean
          started_at: string
          steward_user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          previous_awaiting_claim?: boolean
          started_at?: string
          steward_user_id: string
        }
        Update: {
          company_id?: string
          previous_awaiting_claim?: boolean
          started_at?: string
          steward_user_id?: string
        }
        Relationships: []
      }
      company_territories: {
        Row: {
          company_id: string
          id: string
          is_primary: boolean
          relation_type: string
          territory_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          id?: string
          is_primary?: boolean
          relation_type?: string
          territory_id: string
        }
        Update: {
          company_id?: string
          id?: string
          is_primary?: boolean
          relation_type?: string
          territory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_territories_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_territories_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      company_topics: {
        Row: {
          company_id: string
          id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          id?: string
          topic_id: string
        }
        Update: {
          company_id?: string
          id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_topics_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "company_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      content_translations: {
        Row: {
          auto_generated: boolean
          created_at: string
          entity_id: string
          entity_type: string
          field_name: string
          id: string
          language_code: string
          translated_by: string
          translated_text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_generated?: boolean
          created_at?: string
          entity_id: string
          entity_type: string
          field_name: string
          id?: string
          language_code: string
          translated_by?: string
          translated_text: string
          updated_at?: string
        }
        Update: {
          auto_generated?: boolean
          created_at?: string
          entity_id?: string
          entity_type?: string
          field_name?: string
          id?: string
          language_code?: string
          translated_by?: string
          translated_text?: string
          updated_at?: string
        }
        Relationships: []
      }
      contract_amendments: {
        Row: {
          amendment_number: number
          content: NonNullable<Json>
          contract_id: string
          id: string
          proposed_at: string
          proposed_by: string | null
          resolved_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          amendment_number: number
          content?: NonNullable<Json>
          contract_id: string
          id?: string
          proposed_at?: string
          proposed_by?: string | null
          resolved_at?: string | null
          status?: string
        }
        Update: {
          amendment_number?: number
          content?: NonNullable<Json>
          contract_id?: string
          id?: string
          proposed_at?: string
          proposed_by?: string | null
          resolved_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_amendments_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "quest_contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_signatories: {
        Row: {
          contract_id: string
          id: string
          rejected_at: string | null
          rejection_note: string | null
          signed_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          contract_id: string
          id?: string
          rejected_at?: string | null
          rejection_note?: string | null
          signed_at?: string | null
          user_id: string
        }
        Update: {
          contract_id?: string
          id?: string
          rejected_at?: string | null
          rejection_note?: string | null
          signed_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_signatories_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "quest_contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      contribution_compensations: {
        Row: {
          amount_coins: number
          amount_fiat: number | null
          compensated_at: string
          compensated_by: string | null
          compensation_mode: string
          contribution_id: string
          currency: string
          id: string
          note: string | null
          quest_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_coins: number
          amount_fiat?: number | null
          compensated_at?: string
          compensated_by?: string | null
          compensation_mode?: string
          contribution_id: string
          currency?: string
          id?: string
          note?: string | null
          quest_id?: string | null
          user_id: string
        }
        Update: {
          amount_coins?: number
          amount_fiat?: number | null
          compensated_at?: string
          compensated_by?: string | null
          compensation_mode?: string
          contribution_id?: string
          currency?: string
          id?: string
          note?: string | null
          quest_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contribution_compensations_contribution_id_fkey"
            columns: ["contribution_id"]
            isOneToOne: false
            referencedRelation: "contribution_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_compensations_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      contribution_logs: {
        Row: {
          base_units: number | null
          cash_multiplier: number | null
          coins_compensated: number
          compensation_status: string
          contribution_type: Database["public"]["Enums"]["contribution_type_enum"]
          created_at: string
          credits_earned: number
          ctg_emitted: number
          deliverable_url: string | null
          description: string | null
          difficulty: Database["public"]["Enums"]["difficulty_level"]
          evidence_required: boolean | null
          evidence_url: string | null
          fmv_input: Json | null
          fmv_value: number | null
          guild_id: string | null
          half_days: number | null
          hours_logged: number | null
          id: string
          impact_signal: Json | null
          ip_licence: string
          quest_id: string | null
          re_entry_exit_id: string | null
          review_quorum: number
          review_votes_count: number
          role: string | null
          status: string
          subtask_id: string | null
          task_type: string | null
          territory_id: string | null
          title: string
          trust_signal: Json | null
          user_id: string
          verified_at: string | null
          verified_by_user_id: string | null
          weight_factor: number | null
          weighted_units: number | null
          xp_earned: number
        }
        ComputedFields: never
        Insert: {
          base_units?: number | null
          cash_multiplier?: number | null
          coins_compensated?: number
          compensation_status?: string
          contribution_type?: Database["public"]["Enums"]["contribution_type_enum"]
          created_at?: string
          credits_earned?: number
          ctg_emitted?: number
          deliverable_url?: string | null
          description?: string | null
          difficulty?: Database["public"]["Enums"]["difficulty_level"]
          evidence_required?: never
          evidence_url?: string | null
          fmv_input?: Json | null
          fmv_value?: number | null
          guild_id?: string | null
          half_days?: number | null
          hours_logged?: number | null
          id?: string
          impact_signal?: Json | null
          ip_licence?: string
          quest_id?: string | null
          re_entry_exit_id?: string | null
          review_quorum?: number
          review_votes_count?: number
          role?: string | null
          status?: string
          subtask_id?: string | null
          task_type?: string | null
          territory_id?: string | null
          title: string
          trust_signal?: Json | null
          user_id: string
          verified_at?: string | null
          verified_by_user_id?: string | null
          weight_factor?: number | null
          weighted_units?: number | null
          xp_earned?: number
        }
        Update: {
          base_units?: number | null
          cash_multiplier?: number | null
          coins_compensated?: number
          compensation_status?: string
          contribution_type?: Database["public"]["Enums"]["contribution_type_enum"]
          created_at?: string
          credits_earned?: number
          ctg_emitted?: number
          deliverable_url?: string | null
          description?: string | null
          difficulty?: Database["public"]["Enums"]["difficulty_level"]
          evidence_required?: never
          evidence_url?: string | null
          fmv_input?: Json | null
          fmv_value?: number | null
          guild_id?: string | null
          half_days?: number | null
          hours_logged?: number | null
          id?: string
          impact_signal?: Json | null
          ip_licence?: string
          quest_id?: string | null
          re_entry_exit_id?: string | null
          review_quorum?: number
          review_votes_count?: number
          role?: string | null
          status?: string
          subtask_id?: string | null
          task_type?: string | null
          territory_id?: string | null
          title?: string
          trust_signal?: Json | null
          user_id?: string
          verified_at?: string | null
          verified_by_user_id?: string | null
          weight_factor?: number | null
          weighted_units?: number | null
          xp_earned?: number
        }
        Relationships: [
          {
            foreignKeyName: "contribution_logs_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_logs_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_logs_re_entry_exit_id_fkey"
            columns: ["re_entry_exit_id"]
            isOneToOne: false
            referencedRelation: "contributor_exits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_logs_subtask_id_fkey"
            columns: ["subtask_id"]
            isOneToOne: false
            referencedRelation: "quest_subtasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_logs_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      contribution_review_votes: {
        Row: {
          comment: string | null
          contribution_id: string
          created_at: string
          id: string
          reviewer_user_id: string
          vote: string
        }
        ComputedFields: never
        Insert: {
          comment?: string | null
          contribution_id: string
          created_at?: string
          id?: string
          reviewer_user_id: string
          vote?: string
        }
        Update: {
          comment?: string | null
          contribution_id?: string
          created_at?: string
          id?: string
          reviewer_user_id?: string
          vote?: string
        }
        Relationships: [
          {
            foreignKeyName: "contribution_review_votes_contribution_id_fkey"
            columns: ["contribution_id"]
            isOneToOne: false
            referencedRelation: "contribution_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      contributor_exits: {
        Row: {
          exit_initiated_by: string | null
          exit_note: string | null
          exit_type: Database["public"]["Enums"]["exit_type"]
          exited_at: string
          fmv_at_exit: number
          handover_committed: boolean
          handover_note: string | null
          id: string
          last_contribution_at: string | null
          leaver_class: Database["public"]["Enums"]["leaver_class"]
          pct_at_exit: number
          quest_id: string
          re_entry_allowed: boolean
          redistribution_snapshot: Json | null
          settlement_amount: number
          settlement_pct: number
          settlement_status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          exit_initiated_by?: string | null
          exit_note?: string | null
          exit_type: Database["public"]["Enums"]["exit_type"]
          exited_at?: string
          fmv_at_exit?: number
          handover_committed?: boolean
          handover_note?: string | null
          id?: string
          last_contribution_at?: string | null
          leaver_class: Database["public"]["Enums"]["leaver_class"]
          pct_at_exit?: number
          quest_id: string
          re_entry_allowed?: boolean
          redistribution_snapshot?: Json | null
          settlement_amount?: number
          settlement_pct?: number
          settlement_status?: string
          user_id: string
        }
        Update: {
          exit_initiated_by?: string | null
          exit_note?: string | null
          exit_type?: Database["public"]["Enums"]["exit_type"]
          exited_at?: string
          fmv_at_exit?: number
          handover_committed?: boolean
          handover_note?: string | null
          id?: string
          last_contribution_at?: string | null
          leaver_class?: Database["public"]["Enums"]["leaver_class"]
          pct_at_exit?: number
          quest_id?: string
          re_entry_allowed?: boolean
          redistribution_snapshot?: Json | null
          settlement_amount?: number
          settlement_pct?: number
          settlement_status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contributor_exits_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      conversation_participants: {
        Row: {
          conversation_id: string
          id: string
          joined_at: string
          last_read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          id?: string
          joined_at?: string
          last_read_at?: string
          user_id: string
        }
        Update: {
          conversation_id?: string
          id?: string
          joined_at?: string
          last_read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversation_participants_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      conversations: {
        Row: {
          created_at: string
          created_by: string
          guild_inbox_id: string | null
          id: string
          is_group: boolean
          quest_proposal_id: string | null
          sender_entity_id: string | null
          sender_entity_type: string | null
          sender_label: string | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          guild_inbox_id?: string | null
          id?: string
          is_group?: boolean
          quest_proposal_id?: string | null
          sender_entity_id?: string | null
          sender_entity_type?: string | null
          sender_label?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          guild_inbox_id?: string | null
          id?: string
          is_group?: boolean
          quest_proposal_id?: string | null
          sender_entity_id?: string | null
          sender_entity_type?: string | null
          sender_label?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversations_guild_inbox_id_fkey"
            columns: ["guild_inbox_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversations_quest_proposal_id_fkey"
            columns: ["quest_proposal_id"]
            isOneToOne: false
            referencedRelation: "quest_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      cooperative_designations: {
        Row: {
          company_id: string
          designated_at: string
          designated_by: string | null
          designated_user_id: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          designated_at?: string
          designated_by?: string | null
          designated_user_id: string
        }
        Update: {
          company_id?: string
          designated_at?: string
          designated_by?: string | null
          designated_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cooperative_designations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      cooperative_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      course_enrollments: {
        Row: {
          completed_at: string | null
          course_id: string
          enrolled_at: string
          id: string
          progress_percent: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          course_id: string
          enrolled_at?: string
          id?: string
          progress_percent?: number
          user_id: string
        }
        Update: {
          completed_at?: string | null
          course_id?: string
          enrolled_at?: string
          id?: string
          progress_percent?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_enrollments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_purchases: {
        Row: {
          amount: number | null
          course_id: string
          created_at: string
          currency: string | null
          id: string
          platform_fee_cents: number | null
          platform_fee_rate: number | null
          status: string
          stripe_payment_intent_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          course_id: string
          created_at?: string
          currency?: string | null
          id?: string
          platform_fee_cents?: number | null
          platform_fee_rate?: number | null
          status?: string
          stripe_payment_intent_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number | null
          course_id?: string
          created_at?: string
          currency?: string | null
          id?: string
          platform_fee_cents?: number | null
          platform_fee_rate?: number | null
          status?: string
          stripe_payment_intent_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_purchases_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      course_territories: {
        Row: {
          course_id: string
          id: string
          is_primary: boolean
          relation_type: string
          territory_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          id?: string
          is_primary?: boolean
          relation_type?: string
          territory_id: string
        }
        Update: {
          course_id?: string
          id?: string
          is_primary?: boolean
          relation_type?: string
          territory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_territories_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_territories_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      course_topics: {
        Row: {
          course_id: string
          id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          id?: string
          topic_id: string
        }
        Update: {
          course_id?: string
          id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_topics_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          cover_image_url: string | null
          created_at: string
          deleted_at: string | null
          description: string | null
          id: string
          is_deleted: boolean
          is_free: boolean
          is_published: boolean
          level: string
          owner_company_id: string | null
          owner_guild_id: string | null
          owner_type: string
          owner_user_id: string | null
          price_amount: number | null
          price_currency: string | null
          stripe_price_id: string | null
          title: string
          universe_visibility: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cover_image_url?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_deleted?: boolean
          is_free?: boolean
          is_published?: boolean
          level?: string
          owner_company_id?: string | null
          owner_guild_id?: string | null
          owner_type?: string
          owner_user_id?: string | null
          price_amount?: number | null
          price_currency?: string | null
          stripe_price_id?: string | null
          title: string
          universe_visibility?: string
          updated_at?: string
        }
        Update: {
          cover_image_url?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          id?: string
          is_deleted?: boolean
          is_free?: boolean
          is_published?: boolean
          level?: string
          owner_company_id?: string | null
          owner_guild_id?: string | null
          owner_type?: string
          owner_user_id?: string | null
          price_amount?: number | null
          price_currency?: string | null
          stripe_price_id?: string | null
          title?: string
          universe_visibility?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_owner_company_id_fkey"
            columns: ["owner_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_owner_guild_id_fkey"
            columns: ["owner_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_transactions: {
        Row: {
          amount: number
          created_at: string
          id: string
          related_entity_id: string | null
          related_entity_type: string | null
          source: string | null
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          related_entity_id?: string | null
          related_entity_type?: string | null
          source?: string | null
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          related_entity_id?: string | null
          related_entity_type?: string | null
          source?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      ctg_bounties: {
        Row: {
          action_type: string
          claimed_slots: number
          created_at: string | null
          ctg_reward: number
          description: string | null
          ends_at: string
          id: string
          is_active: boolean | null
          required_count: number
          starts_at: string
          title: string
          total_slots: number
        }
        ComputedFields: never
        Insert: {
          action_type: string
          claimed_slots?: number
          created_at?: string | null
          ctg_reward: number
          description?: string | null
          ends_at: string
          id?: string
          is_active?: boolean | null
          required_count?: number
          starts_at: string
          title: string
          total_slots?: number
        }
        Update: {
          action_type?: string
          claimed_slots?: number
          created_at?: string | null
          ctg_reward?: number
          description?: string | null
          ends_at?: string
          id?: string
          is_active?: boolean | null
          required_count?: number
          starts_at?: string
          title?: string
          total_slots?: number
        }
        Relationships: []
      }
      ctg_bounty_claims: {
        Row: {
          bounty_id: string | null
          claimed_at: string | null
          id: string
          user_id: string
          verified: boolean | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          bounty_id?: string | null
          claimed_at?: string | null
          id?: string
          user_id: string
          verified?: boolean | null
          verified_at?: string | null
        }
        Update: {
          bounty_id?: string | null
          claimed_at?: string | null
          id?: string
          user_id?: string
          verified?: boolean | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ctg_bounty_claims_bounty_id_fkey"
            columns: ["bounty_id"]
            isOneToOne: false
            referencedRelation: "ctg_bounties"
            referencedColumns: ["id"]
          },
        ]
      }
      ctg_commons_wallet: {
        Row: {
          balance: number
          id: string
          lifetime_received: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          id?: string
          lifetime_received?: number
          updated_at?: string
        }
        Update: {
          balance?: number
          id?: string
          lifetime_received?: number
          updated_at?: string
        }
        Relationships: []
      }
      ctg_emission_rules: {
        Row: {
          commons_share_percent: number
          contribution_type: string
          created_at: string
          ctg_amount: number
          id: string
          is_active: boolean
        }
        ComputedFields: never
        Insert: {
          commons_share_percent?: number
          contribution_type: string
          created_at?: string
          ctg_amount?: number
          id?: string
          is_active?: boolean
        }
        Update: {
          commons_share_percent?: number
          contribution_type?: string
          created_at?: string
          ctg_amount?: number
          id?: string
          is_active?: boolean
        }
        Relationships: []
      }
      ctg_exchange_rates: {
        Row: {
          active: boolean
          created_at: string
          id: string
          rate_ctg_to_credits: number
          reason: string | null
          set_by_user_id: string
          valid_from: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          rate_ctg_to_credits?: number
          reason?: string | null
          set_by_user_id: string
          valid_from?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          rate_ctg_to_credits?: number
          reason?: string | null
          set_by_user_id?: string
          valid_from?: string
        }
        Relationships: []
      }
      ctg_transactions: {
        Row: {
          amount: number
          balance_after: number
          counterpart_user_id: string | null
          created_at: string
          id: string
          note: string | null
          related_entity_id: string | null
          related_entity_type: string | null
          reward_key: string | null
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          counterpart_user_id?: string | null
          created_at?: string
          id?: string
          note?: string | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          reward_key?: string | null
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          counterpart_user_id?: string | null
          created_at?: string
          id?: string
          note?: string | null
          related_entity_id?: string | null
          related_entity_type?: string | null
          reward_key?: string | null
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      ctg_wallets: {
        Row: {
          balance: number
          created_at: string
          id: string
          lifetime_earned: number
          lifetime_spent: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          id?: string
          lifetime_earned?: number
          lifetime_spent?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          id?: string
          lifetime_earned?: number
          lifetime_spent?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      decision_poll_votes: {
        Row: {
          applied_weight: number
          created_at: string
          id: string
          objection_reason: string | null
          option_index: number
          poll_id: string
          raw_weight: number
          user_id: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          applied_weight?: number
          created_at?: string
          id?: string
          objection_reason?: string | null
          option_index: number
          poll_id: string
          raw_weight?: number
          user_id: string
          value?: string | null
        }
        Update: {
          applied_weight?: number
          created_at?: string
          id?: string
          objection_reason?: string | null
          option_index?: number
          poll_id?: string
          raw_weight?: number
          user_id?: string
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "decision_poll_votes_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "decision_polls"
            referencedColumns: ["id"]
          },
        ]
      }
      decision_polls: {
        Row: {
          allow_comments: boolean
          allow_vote_change: boolean
          allowed_visibility_role_ids: string[] | null
          allowed_vote_role_ids: string[] | null
          can_manage_decision_audience_type: string
          can_manage_decision_role_ids: string[] | null
          can_vote_audience_type: string
          closes_at: string | null
          created_at: string
          created_by: string
          decision_type: string
          description: string | null
          eligible_roles: Json | null
          entity_id: string
          entity_type: string
          external_ref: string | null
          external_source: string | null
          id: string
          multi_select: boolean
          opens_at: string | null
          options: NonNullable<Json>
          outcome_summary: string | null
          pass_threshold: number | null
          question: string
          quorum_type: string
          quorum_value: number | null
          status: string
          thread_id: string | null
          updated_at: string
          visibility: string
          visibility_audience_type: string
        }
        ComputedFields: never
        Insert: {
          allow_comments?: boolean
          allow_vote_change?: boolean
          allowed_visibility_role_ids?: string[] | null
          allowed_vote_role_ids?: string[] | null
          can_manage_decision_audience_type?: string
          can_manage_decision_role_ids?: string[] | null
          can_vote_audience_type?: string
          closes_at?: string | null
          created_at?: string
          created_by: string
          decision_type?: string
          description?: string | null
          eligible_roles?: Json | null
          entity_id: string
          entity_type: string
          external_ref?: string | null
          external_source?: string | null
          id?: string
          multi_select?: boolean
          opens_at?: string | null
          options?: NonNullable<Json>
          outcome_summary?: string | null
          pass_threshold?: number | null
          question: string
          quorum_type?: string
          quorum_value?: number | null
          status?: string
          thread_id?: string | null
          updated_at?: string
          visibility?: string
          visibility_audience_type?: string
        }
        Update: {
          allow_comments?: boolean
          allow_vote_change?: boolean
          allowed_visibility_role_ids?: string[] | null
          allowed_vote_role_ids?: string[] | null
          can_manage_decision_audience_type?: string
          can_manage_decision_role_ids?: string[] | null
          can_vote_audience_type?: string
          closes_at?: string | null
          created_at?: string
          created_by?: string
          decision_type?: string
          description?: string | null
          eligible_roles?: Json | null
          entity_id?: string
          entity_type?: string
          external_ref?: string | null
          external_source?: string | null
          id?: string
          multi_select?: boolean
          opens_at?: string | null
          options?: NonNullable<Json>
          outcome_summary?: string | null
          pass_threshold?: number | null
          question?: string
          quorum_type?: string
          quorum_value?: number | null
          status?: string
          thread_id?: string | null
          updated_at?: string
          visibility?: string
          visibility_audience_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "decision_polls_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "unit_chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_seed_registry: {
        Row: {
          created_at: string
          id: string
          row_id: string
          seed_key: string
          table_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          row_id: string
          seed_key?: string
          table_name: string
        }
        Update: {
          created_at?: string
          id?: string
          row_id?: string
          seed_key?: string
          table_name?: string
        }
        Relationships: []
      }
      demurrage_log: {
        Row: {
          balance_after: number
          balance_before: number
          created_at: string
          fade_amount: number
          fade_rate: number
          id: string
          treasury_credited: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          balance_after: number
          balance_before: number
          created_at?: string
          fade_amount: number
          fade_rate?: number
          id?: string
          treasury_credited?: boolean
          user_id: string
        }
        Update: {
          balance_after?: number
          balance_before?: number
          created_at?: string
          fade_amount?: number
          fade_rate?: number
          id?: string
          treasury_credited?: boolean
          user_id?: string
        }
        Relationships: []
      }
      digest_read_items: {
        Row: {
          item_key: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          item_key: string
          read_at?: string
          user_id: string
        }
        Update: {
          item_key?: string
          read_at?: string
          user_id?: string
        }
        Relationships: []
      }
      direct_messages: {
        Row: {
          attachment_name: string | null
          attachment_size: number | null
          attachment_type: string | null
          attachment_url: string | null
          content: string
          conversation_id: string
          created_at: string
          id: string
          is_deleted: boolean
          sender_id: string
          sender_label: string | null
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string | null
          attachment_size?: number | null
          attachment_type?: string | null
          attachment_url?: string | null
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          is_deleted?: boolean
          sender_id: string
          sender_label?: string | null
        }
        Update: {
          attachment_name?: string | null
          attachment_size?: number | null
          attachment_type?: string | null
          attachment_url?: string | null
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          is_deleted?: boolean
          sender_id?: string
          sender_label?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "direct_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      discussion_rooms: {
        Row: {
          allowed_role_ids: string[] | null
          audience_type: string
          can_manage_audience_type: string
          can_manage_role_ids: string[] | null
          can_post_audience_type: string
          can_reply_audience_type: string
          created_at: string
          created_by_user_id: string
          description: string | null
          id: string
          is_default: boolean
          name: string
          scope_id: string
          scope_type: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_role_ids?: string[] | null
          audience_type?: string
          can_manage_audience_type?: string
          can_manage_role_ids?: string[] | null
          can_post_audience_type?: string
          can_reply_audience_type?: string
          created_at?: string
          created_by_user_id: string
          description?: string | null
          id?: string
          is_default?: boolean
          name: string
          scope_id: string
          scope_type: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          allowed_role_ids?: string[] | null
          audience_type?: string
          can_manage_audience_type?: string
          can_manage_role_ids?: string[] | null
          can_post_audience_type?: string
          can_reply_audience_type?: string
          created_at?: string
          created_by_user_id?: string
          description?: string | null
          id?: string
          is_default?: boolean
          name?: string
          scope_id?: string
          scope_type?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      distribution_unfairness_reports: {
        Row: {
          created_at: string
          currency: string
          distribution_id: string | null
          id: string
          quest_id: string
          reason: string
          reporter_user_id: string
          resolved_at: string | null
          resolved_by: string | null
          severity: string
          status: string
          superadmin_note: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency: string
          distribution_id?: string | null
          id?: string
          quest_id: string
          reason: string
          reporter_user_id: string
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          superadmin_note?: string | null
        }
        Update: {
          created_at?: string
          currency?: string
          distribution_id?: string | null
          id?: string
          quest_id?: string
          reason?: string
          reporter_user_id?: string
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          superadmin_note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "distribution_unfairness_reports_distribution_id_fkey"
            columns: ["distribution_id"]
            isOneToOne: false
            referencedRelation: "quest_distributions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "distribution_unfairness_reports_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      eco_impact_events: {
        Row: {
          beneficiary_user_ids: string[] | null
          created_at: string
          id: string
          indicator_name: string
          narrative_text: string | null
          natural_system_id: string | null
          quest_id: string
          reward_amount: number
          reward_type: string
          rule_id: string | null
          value_after: Json | null
          value_before: Json | null
        }
        ComputedFields: never
        Insert: {
          beneficiary_user_ids?: string[] | null
          created_at?: string
          id?: string
          indicator_name: string
          narrative_text?: string | null
          natural_system_id?: string | null
          quest_id: string
          reward_amount: number
          reward_type: string
          rule_id?: string | null
          value_after?: Json | null
          value_before?: Json | null
        }
        Update: {
          beneficiary_user_ids?: string[] | null
          created_at?: string
          id?: string
          indicator_name?: string
          narrative_text?: string | null
          natural_system_id?: string | null
          quest_id?: string
          reward_amount?: number
          reward_type?: string
          rule_id?: string | null
          value_after?: Json | null
          value_before?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "eco_impact_events_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eco_impact_events_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eco_impact_events_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "eco_impact_rules"
            referencedColumns: ["id"]
          },
        ]
      }
      eco_impact_rules: {
        Row: {
          comparison_type: string
          created_at: string
          created_by_user_id: string
          evaluation_period: string
          fulfilled_at: string | null
          id: string
          is_active: boolean
          is_fulfilled: boolean
          natural_system_id: string | null
          quest_id: string
          reward_amount: number
          reward_type: string
          target_indicator: string
          target_value: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          comparison_type?: string
          created_at?: string
          created_by_user_id: string
          evaluation_period?: string
          fulfilled_at?: string | null
          id?: string
          is_active?: boolean
          is_fulfilled?: boolean
          natural_system_id?: string | null
          quest_id: string
          reward_amount?: number
          reward_type?: string
          target_indicator: string
          target_value?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          comparison_type?: string
          created_at?: string
          created_by_user_id?: string
          evaluation_period?: string
          fulfilled_at?: string | null
          id?: string
          is_active?: boolean
          is_fulfilled?: boolean
          natural_system_id?: string | null
          quest_id?: string
          reward_amount?: number
          reward_type?: string
          target_indicator?: string
          target_value?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "eco_impact_rules_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eco_impact_rules_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      eco_narratives: {
        Row: {
          created_at: string
          event_id: string | null
          id: string
          indicator_after: Json | null
          indicator_before: Json | null
          indicator_key: string | null
          narrative_text: string
          narrative_type: string
          natural_system_id: string | null
          quest_id: string | null
          territory_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id?: string | null
          id?: string
          indicator_after?: Json | null
          indicator_before?: Json | null
          indicator_key?: string | null
          narrative_text: string
          narrative_type?: string
          natural_system_id?: string | null
          quest_id?: string | null
          territory_id?: string | null
        }
        Update: {
          created_at?: string
          event_id?: string | null
          id?: string
          indicator_after?: Json | null
          indicator_before?: Json | null
          indicator_key?: string | null
          narrative_text?: string
          narrative_type?: string
          natural_system_id?: string | null
          quest_id?: string | null
          territory_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "eco_narratives_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "eco_impact_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eco_narratives_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eco_narratives_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eco_narratives_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      eco_region_lookup: {
        Row: {
          admin_level: string | null
          biome: string | null
          code_admin: string | null
          comments: string | null
          created_at: string
          eco_region_code: string
          eco_region_name: string
          eco_region_scheme: string | null
          id: string
          realm: string | null
          territory_code: string
          territory_granularity: Database["public"]["Enums"]["territorial_granularity"]
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          admin_level?: string | null
          biome?: string | null
          code_admin?: string | null
          comments?: string | null
          created_at?: string
          eco_region_code: string
          eco_region_name: string
          eco_region_scheme?: string | null
          id?: string
          realm?: string | null
          territory_code: string
          territory_granularity: Database["public"]["Enums"]["territorial_granularity"]
          updated_at?: string | null
        }
        Update: {
          admin_level?: string | null
          biome?: string | null
          code_admin?: string | null
          comments?: string | null
          created_at?: string
          eco_region_code?: string
          eco_region_name?: string
          eco_region_scheme?: string | null
          id?: string
          realm?: string | null
          territory_code?: string
          territory_granularity?: Database["public"]["Enums"]["territorial_granularity"]
          updated_at?: string | null
        }
        Relationships: []
      }
      ecosystem_treasury_allocations: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          id: string
          notes: string | null
          period_end: string
          period_label: string
          period_start: string
          reinvestment_amount: number
          shareholder_amount: number
          solidarity_amount: number
          total_surplus: number
          treasury_amount: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          id?: string
          notes?: string | null
          period_end: string
          period_label: string
          period_start: string
          reinvestment_amount?: number
          shareholder_amount?: number
          solidarity_amount?: number
          total_surplus?: number
          treasury_amount?: number
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          id?: string
          notes?: string | null
          period_end?: string
          period_label?: string
          period_start?: string
          reinvestment_amount?: number
          shareholder_amount?: number
          solidarity_amount?: number
          total_surplus?: number
          treasury_amount?: number
        }
        Relationships: []
      }
      email_templates: {
        Row: {
          body_html: string
          cta_label: string | null
          cta_url: string | null
          description: string | null
          id: string
          key: string
          label: string
          subject: string
          updated_at: string
          updated_by_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          body_html: string
          cta_label?: string | null
          cta_url?: string | null
          description?: string | null
          id?: string
          key: string
          label: string
          subject: string
          updated_at?: string
          updated_by_user_id?: string | null
        }
        Update: {
          body_html?: string
          cta_label?: string | null
          cta_url?: string | null
          description?: string | null
          id?: string
          key?: string
          label?: string
          subject?: string
          updated_at?: string
          updated_by_user_id?: string | null
        }
        Relationships: []
      }
      entity_edit_suggestions: {
        Row: {
          assistant: string | null
          changes: NonNullable<Json>
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          entity_id: string
          entity_type: string
          id: string
          reason: string | null
          status: string
          suggested_by: string
        }
        ComputedFields: never
        Insert: {
          assistant?: string | null
          changes: NonNullable<Json>
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          entity_id: string
          entity_type: string
          id?: string
          reason?: string | null
          status?: string
          suggested_by: string
        }
        Update: {
          assistant?: string | null
          changes?: NonNullable<Json>
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          reason?: string | null
          status?: string
          suggested_by?: string
        }
        Relationships: []
      }
      entity_invitations: {
        Row: {
          created_at: string
          created_by: string
          entity_id: string
          entity_type: string
          expires_at: string
          id: string
          invited_user_id: string | null
          revoked_at: string | null
          token_hash: string | null
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          entity_id: string
          entity_type: string
          expires_at: string
          id?: string
          invited_user_id?: string | null
          revoked_at?: string | null
          token_hash?: string | null
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          entity_id?: string
          entity_type?: string
          expires_at?: string
          id?: string
          invited_user_id?: string | null
          revoked_at?: string | null
          token_hash?: string | null
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: []
      }
      entity_member_roles: {
        Row: {
          created_at: string
          entity_role_id: string
          expires_at: string | null
          id: string
          scope_id: string | null
          scope_type: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_role_id: string
          expires_at?: string | null
          id?: string
          scope_id?: string | null
          scope_type?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          entity_role_id?: string
          expires_at?: string | null
          id?: string
          scope_id?: string | null
          scope_type?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entity_member_roles_entity_role_id_fkey"
            columns: ["entity_role_id"]
            isOneToOne: false
            referencedRelation: "entity_roles"
            referencedColumns: ["id"]
          },
        ]
      }
      entity_member_roles_archive: {
        Row: {
          archive_id: string
          archive_reason: string | null
          archived_at: string
          created_at: string | null
          entity_role_id: string | null
          expires_at: string | null
          id: string
          scope_id: string | null
          scope_type: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          archive_id?: string
          archive_reason?: string | null
          archived_at?: string
          created_at?: string | null
          entity_role_id?: string | null
          expires_at?: string | null
          id: string
          scope_id?: string | null
          scope_type?: string | null
          user_id?: string | null
        }
        Update: {
          archive_id?: string
          archive_reason?: string | null
          archived_at?: string
          created_at?: string | null
          entity_role_id?: string | null
          expires_at?: string | null
          id?: string
          scope_id?: string | null
          scope_type?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      entity_roles: {
        Row: {
          code: string | null
          color: string | null
          created_at: string
          duration: string
          duration_months: number | null
          entity_id: string
          entity_type: string
          family: string | null
          how_obtained: string | null
          id: string
          is_default: boolean
          level: number | null
          name: string
          opens: string | null
          requestable: boolean
          requires_dues: boolean
          sort_order: number
          validated_by: string | null
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          color?: string | null
          created_at?: string
          duration?: string
          duration_months?: number | null
          entity_id: string
          entity_type: string
          family?: string | null
          how_obtained?: string | null
          id?: string
          is_default?: boolean
          level?: number | null
          name: string
          opens?: string | null
          requestable?: boolean
          requires_dues?: boolean
          sort_order?: number
          validated_by?: string | null
        }
        Update: {
          code?: string | null
          color?: string | null
          created_at?: string
          duration?: string
          duration_months?: number | null
          entity_id?: string
          entity_type?: string
          family?: string | null
          how_obtained?: string | null
          id?: string
          is_default?: boolean
          level?: number | null
          name?: string
          opens?: string | null
          requestable?: boolean
          requires_dues?: boolean
          sort_order?: number
          validated_by?: string | null
        }
        Relationships: []
      }
      entity_roles_archive: {
        Row: {
          archive_id: string
          archive_reason: string | null
          archived_at: string
          code: string | null
          color: string | null
          created_at: string | null
          entity_id: string | null
          entity_type: string | null
          id: string
          is_default: boolean | null
          level: number | null
          name: string | null
          requires_dues: boolean | null
          sort_order: number | null
        }
        ComputedFields: never
        Insert: {
          archive_id?: string
          archive_reason?: string | null
          archived_at?: string
          code?: string | null
          color?: string | null
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id: string
          is_default?: boolean | null
          level?: number | null
          name?: string | null
          requires_dues?: boolean | null
          sort_order?: number | null
        }
        Update: {
          archive_id?: string
          archive_reason?: string | null
          archived_at?: string
          code?: string | null
          color?: string | null
          created_at?: string | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          is_default?: boolean | null
          level?: number | null
          name?: string | null
          requires_dues?: boolean | null
          sort_order?: number | null
        }
        Relationships: []
      }
      entity_subscriptions: {
        Row: {
          billing_interval: string
          canceled_at: string | null
          created_at: string
          created_by_user_id: string | null
          entity_id: string
          entity_type: string
          id: string
          member_discount: boolean
          plan_id: string
          seats: number
          started_at: string
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          billing_interval: string
          canceled_at?: string | null
          created_at?: string
          created_by_user_id?: string | null
          entity_id: string
          entity_type: string
          id?: string
          member_discount?: boolean
          plan_id: string
          seats: number
          started_at?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          billing_interval?: string
          canceled_at?: string | null
          created_at?: string
          created_by_user_id?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          member_discount?: boolean
          plan_id?: string
          seats?: number
          started_at?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entity_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      entity_suggestions: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          entity_id: string
          entity_type: string
          guild_id: string
          id: string
          org_kind: string | null
          status: string
          territory_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          entity_id: string
          entity_type: string
          guild_id: string
          id?: string
          org_kind?: string | null
          status?: string
          territory_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          entity_id?: string
          entity_type?: string
          guild_id?: string
          id?: string
          org_kind?: string | null
          status?: string
          territory_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entity_suggestions_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entity_suggestions_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      environmental_datasets: {
        Row: {
          api_base_url: string | null
          api_endpoint: string | null
          api_method: string | null
          api_params_template: Json | null
          created_at: string
          dataset_type: string | null
          description: string | null
          example_response: Json | null
          fetch_method: Database["public"]["Enums"]["dataset_fetch_method"]
          granularity: Database["public"]["Enums"]["dataset_granularity"]
          id: string
          is_active: boolean
          metadata_schema: Json | null
          response_mapping: Json | null
          source: string
          title: string
          update_frequency: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_base_url?: string | null
          api_endpoint?: string | null
          api_method?: string | null
          api_params_template?: Json | null
          created_at?: string
          dataset_type?: string | null
          description?: string | null
          example_response?: Json | null
          fetch_method?: Database["public"]["Enums"]["dataset_fetch_method"]
          granularity?: Database["public"]["Enums"]["dataset_granularity"]
          id?: string
          is_active?: boolean
          metadata_schema?: Json | null
          response_mapping?: Json | null
          source: string
          title: string
          update_frequency?: string | null
          updated_at?: string
        }
        Update: {
          api_base_url?: string | null
          api_endpoint?: string | null
          api_method?: string | null
          api_params_template?: Json | null
          created_at?: string
          dataset_type?: string | null
          description?: string | null
          example_response?: Json | null
          fetch_method?: Database["public"]["Enums"]["dataset_fetch_method"]
          granularity?: Database["public"]["Enums"]["dataset_granularity"]
          id?: string
          is_active?: boolean
          metadata_schema?: Json | null
          response_mapping?: Json | null
          source?: string
          title?: string
          update_frequency?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      exit_votes: {
        Row: {
          exit_id: string
          id: string
          note: string | null
          vote: string
          voted_at: string
          voter_user_id: string
        }
        ComputedFields: never
        Insert: {
          exit_id: string
          id?: string
          note?: string | null
          vote: string
          voted_at?: string
          voter_user_id: string
        }
        Update: {
          exit_id?: string
          id?: string
          note?: string | null
          vote?: string
          voted_at?: string
          voter_user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exit_votes_exit_id_fkey"
            columns: ["exit_id"]
            isOneToOne: false
            referencedRelation: "contributor_exits"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_flags: {
        Row: {
          category: string
          created_at: string
          description: string | null
          enabled: boolean
          id: string
          key: string
          label: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          description?: string | null
          enabled?: boolean
          id?: string
          key: string
          label: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          enabled?: boolean
          id?: string
          key?: string
          label?: string
          updated_at?: string
        }
        Relationships: []
      }
      feature_suggestions: {
        Row: {
          admin_comment: string | null
          confidence_score: number | null
          created_at: string
          id: string
          interpreted_action_type: string | null
          original_text: string
          persona_at_time: string | null
          source: string
          status: string
          tags: string[] | null
          updated_at: string
          user_explicit: boolean
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          admin_comment?: string | null
          confidence_score?: number | null
          created_at?: string
          id?: string
          interpreted_action_type?: string | null
          original_text: string
          persona_at_time?: string | null
          source?: string
          status?: string
          tags?: string[] | null
          updated_at?: string
          user_explicit?: boolean
          user_id?: string | null
        }
        Update: {
          admin_comment?: string | null
          confidence_score?: number | null
          created_at?: string
          id?: string
          interpreted_action_type?: string | null
          original_text?: string
          persona_at_time?: string | null
          source?: string
          status?: string
          tags?: string[] | null
          updated_at?: string
          user_explicit?: boolean
          user_id?: string | null
        }
        Relationships: []
      }
      feed_posts: {
        Row: {
          author_user_id: string
          content: string | null
          context_id: string | null
          context_type: string
          created_at: string
          deleted_at: string | null
          id: string
          is_deleted: boolean
          posted_as_entity_id: string | null
          posted_as_entity_type: string | null
          posted_as_label: string | null
          reshared_post_id: string | null
          room_id: string | null
          updated_at: string
          upvote_count: number
          visibility: string
          web_visibility_override: string
        }
        ComputedFields: never
        Insert: {
          author_user_id: string
          content?: string | null
          context_id?: string | null
          context_type?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_deleted?: boolean
          posted_as_entity_id?: string | null
          posted_as_entity_type?: string | null
          posted_as_label?: string | null
          reshared_post_id?: string | null
          room_id?: string | null
          updated_at?: string
          upvote_count?: number
          visibility?: string
          web_visibility_override?: string
        }
        Update: {
          author_user_id?: string
          content?: string | null
          context_id?: string | null
          context_type?: string
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_deleted?: boolean
          posted_as_entity_id?: string | null
          posted_as_entity_type?: string | null
          posted_as_label?: string | null
          reshared_post_id?: string | null
          room_id?: string | null
          updated_at?: string
          upvote_count?: number
          visibility?: string
          web_visibility_override?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_posts_reshared_post_id_fkey"
            columns: ["reshared_post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_posts_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "discussion_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      follows: {
        Row: {
          created_at: string
          follower_id: string
          id: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          follower_id: string
          id?: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          id?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      giveback_distribution_rules: {
        Row: {
          created_at: string
          guild_id: string | null
          id: string
          percentage: number
          target_type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guild_id?: string | null
          id?: string
          percentage?: number
          target_type?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          guild_id?: string | null
          id?: string
          percentage?: number
          target_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "giveback_distribution_rules_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      gratitude_donations: {
        Row: {
          amount_credits: number
          amount_fiat: number
          booking_id: string | null
          created_at: string
          currency: string | null
          from_user_id: string | null
          id: string
          metadata: Json | null
          to_guild_id: string | null
          to_target_type: string
        }
        ComputedFields: never
        Insert: {
          amount_credits?: number
          amount_fiat?: number
          booking_id?: string | null
          created_at?: string
          currency?: string | null
          from_user_id?: string | null
          id?: string
          metadata?: Json | null
          to_guild_id?: string | null
          to_target_type: string
        }
        Update: {
          amount_credits?: number
          amount_fiat?: number
          booking_id?: string | null
          created_at?: string
          currency?: string | null
          from_user_id?: string | null
          id?: string
          metadata?: Json | null
          to_guild_id?: string | null
          to_target_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "gratitude_donations_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gratitude_donations_to_guild_id_fkey"
            columns: ["to_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_admin_entities: {
        Row: {
          added_by: string | null
          created_at: string
          entity_id: string
          entity_type: string
          guild_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          guild_id: string
          id?: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          guild_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_admin_entities_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_affiliation_categories: {
        Row: {
          color: string
          created_at: string
          guild_id: string
          id: string
          name: string
          natures: string[]
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          guild_id: string
          id?: string
          name: string
          natures?: string[]
          sort_order?: number
        }
        Update: {
          color?: string
          created_at?: string
          guild_id?: string
          id?: string
          name?: string
          natures?: string[]
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "guild_affiliation_categories_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_affiliation_events: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          entity_id: string
          entity_type: string
          guild_id: string
          id: string
          previous_user_id: string | null
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          guild_id: string
          id?: string
          previous_user_id?: string | null
          reason?: string | null
          user_id: string
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          guild_id?: string
          id?: string
          previous_user_id?: string | null
          reason?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_affiliation_events_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_affiliations: {
        Row: {
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          ends_at: string | null
          entity_id: string
          entity_type: string
          guild_id: string
          id: string
          role: string
          source: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          ends_at?: string | null
          entity_id: string
          entity_type: string
          guild_id: string
          id?: string
          role?: string
          source?: string
          status?: string
          user_id: string
        }
        Update: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          ends_at?: string | null
          entity_id?: string
          entity_type?: string
          guild_id?: string
          id?: string
          role?: string
          source?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_affiliations_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_agent_channels: {
        Row: {
          agent_id: string
          config: NonNullable<Json>
          created_at: string
          created_by: string
          id: string
          label: string | null
          last_error: string | null
          status: string
          type: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          config?: NonNullable<Json>
          created_at?: string
          created_by: string
          id?: string
          label?: string | null
          last_error?: string | null
          status?: string
          type: string
        }
        Update: {
          agent_id?: string
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string
          id?: string
          label?: string | null
          last_error?: string | null
          status?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_agent_channels_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "guild_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_agent_conversations: {
        Row: {
          agent_id: string
          channel_id: string | null
          created_at: string
          external_chat_id: string | null
          id: string
          last_message_at: string
          member_user_id: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          channel_id?: string | null
          created_at?: string
          external_chat_id?: string | null
          id?: string
          last_message_at?: string
          member_user_id?: string | null
          title?: string | null
        }
        Update: {
          agent_id?: string
          channel_id?: string | null
          created_at?: string
          external_chat_id?: string | null
          id?: string
          last_message_at?: string
          member_user_id?: string | null
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guild_agent_conversations_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "guild_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_agent_conversations_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "guild_agent_channels"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_agent_documents: {
        Row: {
          agent_id: string
          chunk_index: number
          content: string
          created_at: string
          embedding: string | null
          external_id: string | null
          id: string
          metadata: NonNullable<Json>
          source_id: string | null
          title: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          chunk_index?: number
          content: string
          created_at?: string
          embedding?: string | null
          external_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          source_id?: string | null
          title?: string | null
        }
        Update: {
          agent_id?: string
          chunk_index?: number
          content?: string
          created_at?: string
          embedding?: string | null
          external_id?: string | null
          id?: string
          metadata?: NonNullable<Json>
          source_id?: string | null
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guild_agent_documents_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "guild_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_agent_documents_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "guild_agent_sources"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_agent_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          metadata: NonNullable<Json>
          role: string
          tool_calls: Json | null
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          role: string
          tool_calls?: Json | null
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          role?: string
          tool_calls?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "guild_agent_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "guild_agent_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_agent_sources: {
        Row: {
          agent_id: string
          config: NonNullable<Json>
          created_at: string
          created_by: string
          document_count: number
          id: string
          last_error: string | null
          last_sync_at: string | null
          status: string
          title: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          config?: NonNullable<Json>
          created_at?: string
          created_by: string
          document_count?: number
          id?: string
          last_error?: string | null
          last_sync_at?: string | null
          status?: string
          title?: string | null
          type: string
        }
        Update: {
          agent_id?: string
          config?: NonNullable<Json>
          created_at?: string
          created_by?: string
          document_count?: number
          id?: string
          last_error?: string | null
          last_sync_at?: string | null
          status?: string
          title?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_agent_sources_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "guild_agents"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_agents: {
        Row: {
          allow_mcp_write: boolean
          avatar_url: string | null
          created_at: string
          created_by: string
          guild_id: string
          id: string
          model: string
          name: string
          persona_prompt: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allow_mcp_write?: boolean
          avatar_url?: string | null
          created_at?: string
          created_by: string
          guild_id: string
          id?: string
          model?: string
          name?: string
          persona_prompt?: string
          status?: string
          updated_at?: string
        }
        Update: {
          allow_mcp_write?: boolean
          avatar_url?: string | null
          created_at?: string
          created_by?: string
          guild_id?: string
          id?: string
          model?: string
          name?: string
          persona_prompt?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_agents_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: true
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_applications: {
        Row: {
          admin_note: string | null
          answers: Json | null
          applicant_user_id: string
          created_at: string
          guild_id: string
          id: string
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          status: Database["public"]["Enums"]["guild_application_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          answers?: Json | null
          applicant_user_id: string
          created_at?: string
          guild_id: string
          id?: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: Database["public"]["Enums"]["guild_application_status"]
          updated_at?: string
        }
        Update: {
          admin_note?: string | null
          answers?: Json | null
          applicant_user_id?: string
          created_at?: string
          guild_id?: string
          id?: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: Database["public"]["Enums"]["guild_application_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_applications_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_claim_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          guild_id: string
          id: string
          message: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          guild_id: string
          id?: string
          message?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          guild_id?: string
          id?: string
          message?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_claim_requests_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_contribution_weights: {
        Row: {
          created_at: string
          guild_id: string
          id: string
          task_type: string
          updated_at: string
          weight_factor: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guild_id: string
          id?: string
          task_type: string
          updated_at?: string
          weight_factor?: number
        }
        Update: {
          created_at?: string
          guild_id?: string
          id?: string
          task_type?: string
          updated_at?: string
          weight_factor?: number
        }
        Relationships: []
      }
      guild_credit_transactions: {
        Row: {
          amount: number
          created_at: string
          currency: string
          guild_id: string
          id: string
          source: string | null
          type: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          currency?: string
          guild_id: string
          id?: string
          source?: string | null
          type: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          guild_id?: string
          id?: string
          source?: string | null
          type?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guild_credit_transactions_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_decisions: {
        Row: {
          created_at: string
          description: string | null
          guild_id: string
          id: string
          proposed_by: string
          status: string
          title: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          guild_id: string
          id?: string
          proposed_by: string
          status?: string
          title: string
          type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          guild_id?: string
          id?: string
          proposed_by?: string
          status?: string
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_decisions_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_docs: {
        Row: {
          content: string | null
          created_at: string
          created_by_user_id: string
          guild_id: string
          id: string
          is_pinned: boolean
          title: string
          updated_at: string
          updated_by_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          content?: string | null
          created_at?: string
          created_by_user_id: string
          guild_id: string
          id?: string
          is_pinned?: boolean
          title: string
          updated_at?: string
          updated_by_user_id?: string | null
        }
        Update: {
          content?: string | null
          created_at?: string
          created_by_user_id?: string
          guild_id?: string
          id?: string
          is_pinned?: boolean
          title?: string
          updated_at?: string
          updated_by_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guild_docs_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_entity_links: {
        Row: {
          created_at: string
          created_by: string | null
          ends_at: string | null
          entity_id: string
          entity_type: string
          from_pack: boolean | null
          guild_id: string
          id: string
          link_type: string
          quest_id: string | null
          requested_by: string
          source_plan_code: string | null
          source_user_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          entity_id: string
          entity_type: string
          from_pack?: never
          guild_id: string
          id?: string
          link_type: string
          quest_id?: string | null
          requested_by?: string
          source_plan_code?: string | null
          source_user_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          entity_id?: string
          entity_type?: string
          from_pack?: never
          guild_id?: string
          id?: string
          link_type?: string
          quest_id?: string | null
          requested_by?: string
          source_plan_code?: string | null
          source_user_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_entity_links_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_entity_links_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_event_attendees: {
        Row: {
          accepted_at: string | null
          cancelled_at: string | null
          email: string | null
          event_id: string
          id: string
          name: string | null
          notes: string | null
          payment_status: string
          platform_fee_cents: number | null
          platform_fee_rate: number | null
          refunded_at: string | null
          registered_at: string
          status: string
          stripe_payment_intent_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          cancelled_at?: string | null
          email?: string | null
          event_id: string
          id?: string
          name?: string | null
          notes?: string | null
          payment_status?: string
          platform_fee_cents?: number | null
          platform_fee_rate?: number | null
          refunded_at?: string | null
          registered_at?: string
          status?: string
          stripe_payment_intent_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          cancelled_at?: string | null
          email?: string | null
          event_id?: string
          id?: string
          name?: string | null
          notes?: string | null
          payment_status?: string
          platform_fee_cents?: number | null
          platform_fee_rate?: number | null
          refunded_at?: string | null
          registered_at?: string
          status?: string
          stripe_payment_intent_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guild_event_attendees_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "guild_events"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_events: {
        Row: {
          acceptance_mode: string
          call_url: string | null
          created_at: string
          created_by_user_id: string
          currency: string | null
          description: string | null
          end_at: string | null
          guild_id: string
          id: string
          is_cancelled: boolean
          is_paid: boolean
          location_text: string | null
          location_type: string
          max_attendees: number | null
          price_per_ticket: number | null
          start_at: string
          status: string
          title: string
          updated_at: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          acceptance_mode?: string
          call_url?: string | null
          created_at?: string
          created_by_user_id: string
          currency?: string | null
          description?: string | null
          end_at?: string | null
          guild_id: string
          id?: string
          is_cancelled?: boolean
          is_paid?: boolean
          location_text?: string | null
          location_type?: string
          max_attendees?: number | null
          price_per_ticket?: number | null
          start_at: string
          status?: string
          title: string
          updated_at?: string
          visibility?: string
        }
        Update: {
          acceptance_mode?: string
          call_url?: string | null
          created_at?: string
          created_by_user_id?: string
          currency?: string | null
          description?: string | null
          end_at?: string | null
          guild_id?: string
          id?: string
          is_cancelled?: boolean
          is_paid?: boolean
          location_text?: string | null
          location_type?: string
          max_attendees?: number | null
          price_per_ticket?: number | null
          start_at?: string
          status?: string
          title?: string
          updated_at?: string
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_events_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_expiry_reminders: {
        Row: {
          days: number
          period_end: string
          sent_at: string
          subject_id: string
        }
        ComputedFields: never
        Insert: {
          days: number
          period_end: string
          sent_at?: string
          subject_id: string
        }
        Update: {
          days?: number
          period_end?: string
          sent_at?: string
          subject_id?: string
        }
        Relationships: []
      }
      guild_mcp_tokens: {
        Row: {
          created_at: string
          created_by: string
          guild_id: string
          id: string
          last_used_at: string | null
          name: string
          revoked_at: string | null
          scopes: string[]
          token_hash: string
          token_prefix: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          guild_id: string
          id?: string
          last_used_at?: string | null
          name: string
          revoked_at?: string | null
          scopes?: string[]
          token_hash: string
          token_prefix: string
        }
        Update: {
          created_at?: string
          created_by?: string
          guild_id?: string
          id?: string
          last_used_at?: string | null
          name?: string
          revoked_at?: string | null
          scopes?: string[]
          token_hash?: string
          token_prefix?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_mcp_tokens_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_members: {
        Row: {
          guild_id: string
          id: string
          joined_at: string
          role: Database["public"]["Enums"]["guild_member_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          guild_id: string
          id?: string
          joined_at?: string
          role?: Database["public"]["Enums"]["guild_member_role"]
          user_id: string
        }
        Update: {
          guild_id?: string
          id?: string
          joined_at?: string
          role?: Database["public"]["Enums"]["guild_member_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_members_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_membership_codes: {
        Row: {
          code: string
          created_at: string
          destination: string | null
          guild_id: string
          id: string
          occupant_entity_id: string | null
          occupant_entity_type: string | null
          order_id: string | null
          payer_entity_id: string | null
          payer_entity_type: string | null
          payer_user_id: string | null
          plan_code: string
          position: number
          redeemed_at: string | null
          redeemed_by_user_id: string | null
          revoked_at: string | null
          slot: string
          stripe_subscription_id: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          destination?: string | null
          guild_id: string
          id?: string
          occupant_entity_id?: string | null
          occupant_entity_type?: string | null
          order_id?: string | null
          payer_entity_id?: string | null
          payer_entity_type?: string | null
          payer_user_id?: string | null
          plan_code: string
          position: number
          redeemed_at?: string | null
          redeemed_by_user_id?: string | null
          revoked_at?: string | null
          slot: string
          stripe_subscription_id: string
          valid_until?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          destination?: string | null
          guild_id?: string
          id?: string
          occupant_entity_id?: string | null
          occupant_entity_type?: string | null
          order_id?: string | null
          payer_entity_id?: string | null
          payer_entity_type?: string | null
          payer_user_id?: string | null
          plan_code?: string
          position?: number
          redeemed_at?: string | null
          redeemed_by_user_id?: string | null
          revoked_at?: string | null
          slot?: string
          stripe_subscription_id?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guild_membership_codes_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_membership_codes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "guild_seat_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_membership_plans: {
        Row: {
          active: boolean
          badge_codes: string[]
          base_amount_cents: number
          benefits: string[]
          billing_interval: string
          code: string
          created_at: string
          currency: string
          description: string | null
          extra_person_plan_code: string | null
          guild_id: string
          id: string
          label: string
          large_place_plan_code: string | null
          level: number | null
          per_extra_person_cents: number
          per_large_place_cents: number
          per_seat: boolean
          per_small_place_cents: number
          small_place_plan_code: string | null
          sort_order: number
          transfer_allowed: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          badge_codes?: string[]
          base_amount_cents?: number
          benefits?: string[]
          billing_interval?: string
          code: string
          created_at?: string
          currency?: string
          description?: string | null
          extra_person_plan_code?: string | null
          guild_id: string
          id?: string
          label: string
          large_place_plan_code?: string | null
          level?: number | null
          per_extra_person_cents?: number
          per_large_place_cents?: number
          per_seat?: boolean
          per_small_place_cents?: number
          small_place_plan_code?: string | null
          sort_order?: number
          transfer_allowed?: boolean
        }
        Update: {
          active?: boolean
          badge_codes?: string[]
          base_amount_cents?: number
          benefits?: string[]
          billing_interval?: string
          code?: string
          created_at?: string
          currency?: string
          description?: string | null
          extra_person_plan_code?: string | null
          guild_id?: string
          id?: string
          label?: string
          large_place_plan_code?: string | null
          level?: number | null
          per_extra_person_cents?: number
          per_large_place_cents?: number
          per_seat?: boolean
          per_small_place_cents?: number
          small_place_plan_code?: string | null
          sort_order?: number
          transfer_allowed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "guild_membership_plans_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_quest_classes: {
        Row: {
          access_min_level: string
          access_mode: string | null
          archived_at: string | null
          code: string
          created_at: string
          description: string | null
          guild_id: string
          id: string
          label: string
          long_running: boolean
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_min_level?: string
          access_mode?: string | null
          archived_at?: string | null
          code: string
          created_at?: string
          description?: string | null
          guild_id: string
          id?: string
          label: string
          long_running?: boolean
          sort_order?: number
          updated_at?: string
        }
        Update: {
          access_min_level?: string
          access_mode?: string | null
          archived_at?: string | null
          code?: string
          created_at?: string
          description?: string | null
          guild_id?: string
          id?: string
          label?: string
          long_running?: boolean
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_quest_classes_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_quest_proposals: {
        Row: {
          assistant: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          description: string | null
          guild_id: string
          id: string
          proposed_by: string
          quest_id: string | null
          reprise: Json | null
          status: string
          title: string
          why: string | null
        }
        ComputedFields: never
        Insert: {
          assistant?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string | null
          guild_id: string
          id?: string
          proposed_by: string
          quest_id?: string | null
          reprise?: Json | null
          status?: string
          title: string
          why?: string | null
        }
        Update: {
          assistant?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          description?: string | null
          guild_id?: string
          id?: string
          proposed_by?: string
          quest_id?: string | null
          reprise?: Json | null
          status?: string
          title?: string
          why?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guild_quest_proposals_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_quest_proposals_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_role_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          entity_role_id: string
          guild_id: string
          id: string
          message: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          entity_role_id: string
          guild_id: string
          id?: string
          message?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          entity_role_id?: string
          guild_id?: string
          id?: string
          message?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_role_requests_entity_role_id_fkey"
            columns: ["entity_role_id"]
            isOneToOne: false
            referencedRelation: "entity_roles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_role_requests_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_seat_events: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          guild_id: string
          id: string
          reason: string | null
          seat_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          guild_id: string
          id?: string
          reason?: string | null
          seat_id?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          guild_id?: string
          id?: string
          reason?: string | null
          seat_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guild_seat_events_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_seat_orders: {
        Row: {
          amount_due_cents: number | null
          amount_paid_cents: number | null
          billing: Json | null
          cancel_at_period_end: boolean
          created_at: string
          currency: string
          current_period_end: string | null
          guild_id: string
          id: string
          invoice_number: string | null
          ordered_by: string | null
          own_seat_pending: boolean
          payer_entity_id: string | null
          payer_entity_type: string | null
          payment_method: string
          plan_code: string
          received_at: string | null
          received_by: string | null
          reference: string | null
          renewal_reminder_sent_for: string | null
          renewed_seat_ids: string[] | null
          renews_order_id: string | null
          seats_members: number
          seats_tiers: number
          solidarity_use_id: string | null
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          unit_amount_cents: number
        }
        ComputedFields: never
        Insert: {
          amount_due_cents?: number | null
          amount_paid_cents?: number | null
          billing?: Json | null
          cancel_at_period_end?: boolean
          created_at?: string
          currency?: string
          current_period_end?: string | null
          guild_id: string
          id?: string
          invoice_number?: string | null
          ordered_by?: string | null
          own_seat_pending?: boolean
          payer_entity_id?: string | null
          payer_entity_type?: string | null
          payment_method?: string
          plan_code: string
          received_at?: string | null
          received_by?: string | null
          reference?: string | null
          renewal_reminder_sent_for?: string | null
          renewed_seat_ids?: string[] | null
          renews_order_id?: string | null
          seats_members?: number
          seats_tiers?: number
          solidarity_use_id?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          unit_amount_cents: number
        }
        Update: {
          amount_due_cents?: number | null
          amount_paid_cents?: number | null
          billing?: Json | null
          cancel_at_period_end?: boolean
          created_at?: string
          currency?: string
          current_period_end?: string | null
          guild_id?: string
          id?: string
          invoice_number?: string | null
          ordered_by?: string | null
          own_seat_pending?: boolean
          payer_entity_id?: string | null
          payer_entity_type?: string | null
          payment_method?: string
          plan_code?: string
          received_at?: string | null
          received_by?: string | null
          reference?: string | null
          renewal_reminder_sent_for?: string | null
          renewed_seat_ids?: string[] | null
          renews_order_id?: string | null
          seats_members?: number
          seats_tiers?: number
          solidarity_use_id?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          unit_amount_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "guild_seat_orders_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_seat_orders_renews_order_id_fkey"
            columns: ["renews_order_id"]
            isOneToOne: false
            referencedRelation: "guild_seat_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_seat_orders_solidarity_use_id_fkey"
            columns: ["solidarity_use_id"]
            isOneToOne: false
            referencedRelation: "guild_solidarity_code_uses"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_service_visibility: {
        Row: {
          created_at: string
          guild_id: string
          id: string
          is_visible: boolean
          service_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guild_id: string
          id?: string
          is_visible?: boolean
          service_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          guild_id?: string
          id?: string
          is_visible?: boolean
          service_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_service_visibility_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_service_visibility_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_solidarity_code_uses: {
        Row: {
          amount_off_cents: number
          code_id: string
          created_at: string
          guild_id: string
          id: string
          plan_code: string
          reserved_until: string
          status: string
          stripe_session_id: string | null
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_off_cents: number
          code_id: string
          created_at?: string
          guild_id: string
          id?: string
          plan_code: string
          reserved_until: string
          status?: string
          stripe_session_id?: string | null
          used_at?: string | null
          user_id: string
        }
        Update: {
          amount_off_cents?: number
          code_id?: string
          created_at?: string
          guild_id?: string
          id?: string
          plan_code?: string
          reserved_until?: string
          status?: string
          stripe_session_id?: string | null
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_solidarity_code_uses_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: false
            referencedRelation: "guild_solidarity_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_solidarity_code_uses_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_solidarity_codes: {
        Row: {
          active: boolean
          amount_off_cents: number
          code: string
          created_at: string
          created_by: string | null
          expires_at: string | null
          guild_id: string
          id: string
          max_uses: number | null
          note: string | null
          on_renewals: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount_off_cents: number
          code: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          guild_id: string
          id?: string
          max_uses?: number | null
          note?: string | null
          on_renewals?: boolean
        }
        Update: {
          active?: boolean
          amount_off_cents?: number
          code?: string
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          guild_id?: string
          id?: string
          max_uses?: number | null
          note?: string | null
          on_renewals?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "guild_solidarity_codes_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_stewardships: {
        Row: {
          guild_id: string
          previous_agent_id: string | null
          previous_claimed_at: string | null
          previous_claimed_by: string | null
          started_at: string
          steward_user_id: string
        }
        ComputedFields: never
        Insert: {
          guild_id: string
          previous_agent_id?: string | null
          previous_claimed_at?: string | null
          previous_claimed_by?: string | null
          started_at?: string
          steward_user_id: string
        }
        Update: {
          guild_id?: string
          previous_agent_id?: string | null
          previous_claimed_at?: string | null
          previous_claimed_by?: string | null
          started_at?: string
          steward_user_id?: string
        }
        Relationships: []
      }
      guild_territories: {
        Row: {
          guild_id: string
          id: string
          is_primary: boolean
          relation_type: string
          territory_id: string
        }
        ComputedFields: never
        Insert: {
          guild_id: string
          id?: string
          is_primary?: boolean
          relation_type?: string
          territory_id: string
        }
        Update: {
          guild_id?: string
          id?: string
          is_primary?: boolean
          relation_type?: string
          territory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_territories_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_territories_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_topics: {
        Row: {
          guild_id: string
          id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          guild_id: string
          id?: string
          topic_id: string
        }
        Update: {
          guild_id?: string
          id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_topics_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guild_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_transfer_settings: {
        Row: {
          beneficiary: string | null
          bic: string | null
          guild_id: string
          iban: string | null
          instructions: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          beneficiary?: string | null
          bic?: string | null
          guild_id: string
          iban?: string | null
          instructions?: string | null
          updated_at?: string
        }
        Update: {
          beneficiary?: string | null
          bic?: string | null
          guild_id?: string
          iban?: string | null
          instructions?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_transfer_settings_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: true
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guild_wallets: {
        Row: {
          coins_balance: number
          created_at: string
          credits_balance: number
          guild_id: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coins_balance?: number
          created_at?: string
          credits_balance?: number
          guild_id: string
          id?: string
          updated_at?: string
        }
        Update: {
          coins_balance?: number
          created_at?: string
          credits_balance?: number
          guild_id?: string
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guild_wallets_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: true
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      guilds: {
        Row: {
          abandonment_threshold_days: number
          allow_agent_crawling: boolean
          allow_agent_subscription: boolean
          application_questions: Json | null
          auto_created_by_agent_id: string | null
          banner_url: string | null
          billing_model: string
          cash_multiplier: number
          claim_origin_company_id: string | null
          claimed_at: string | null
          claimed_by: string | null
          coins_balance: number
          config_model: string | null
          created_at: string
          created_by_user_id: string | null
          credits_balance: number
          deleted_at: string | null
          description: string | null
          dues_reminder_at: string | null
          enable_membership: boolean
          entry_fee_credits: number | null
          entry_fee_max_credits: number | null
          euro_membership_enabled: boolean
          evidence_required_override: boolean | null
          exit_bad_leaver_decision: string
          exit_bad_leaver_fmv_pct: number
          exit_good_leaver_fmv_pct: number
          exit_graceful_fmv_pct: number
          featured_order: number | null
          features_config: NonNullable<Json>
          feedpoint_default_guilds: boolean
          feedpoint_default_partner_entities: boolean
          feedpoint_default_posts: boolean
          feedpoint_default_quests: boolean
          feedpoint_default_services: boolean
          fmv_rate_per_half_day: number
          governance_model: string
          id: string
          instagram_url: string | null
          is_approved: boolean
          is_deleted: boolean
          is_draft: boolean
          is_physical_place: boolean
          join_page: Json | null
          join_policy: Database["public"]["Enums"]["guild_join_policy"]
          joining_fee_credits: number | null
          linkedin_url: string | null
          logo_url: string | null
          member_xp_bonus_percent: number
          members_only_events: boolean
          members_only_quests: boolean
          members_only_voting: boolean
          membership_benefits_text: string | null
          membership_commitments_text: string | null
          membership_duration_months: number | null
          membership_style: string
          monthly_fee_credits: number | null
          monthly_fee_max_credits: number | null
          name: string
          ocu_default_enabled: boolean
          public_visibility: string
          quest_access_default: string
          quest_access_levels: NonNullable<Json>
          quest_access_min_level: string
          quest_access_plans: string[]
          quest_access_role_ids: string[]
          redistribution_percent: number
          requires_application_before_payment: boolean
          sales_commission_default_pct: number
          stripe_account_ref: string | null
          twitter_url: string | null
          type: Database["public"]["Enums"]["guild_type"]
          type_chosen_at: string | null
          universe_visibility: string
          updated_at: string
          value_factor: number
          web_scopes: string[] | null
          web_tags: string[] | null
          web_visibility_override: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          abandonment_threshold_days?: number
          allow_agent_crawling?: boolean
          allow_agent_subscription?: boolean
          application_questions?: Json | null
          auto_created_by_agent_id?: string | null
          banner_url?: string | null
          billing_model?: string
          cash_multiplier?: number
          claim_origin_company_id?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          coins_balance?: number
          config_model?: string | null
          created_at?: string
          created_by_user_id?: string | null
          credits_balance?: number
          deleted_at?: string | null
          description?: string | null
          dues_reminder_at?: string | null
          enable_membership?: boolean
          entry_fee_credits?: number | null
          entry_fee_max_credits?: number | null
          euro_membership_enabled?: boolean
          evidence_required_override?: boolean | null
          exit_bad_leaver_decision?: string
          exit_bad_leaver_fmv_pct?: number
          exit_good_leaver_fmv_pct?: number
          exit_graceful_fmv_pct?: number
          featured_order?: number | null
          features_config?: NonNullable<Json>
          feedpoint_default_guilds?: boolean
          feedpoint_default_partner_entities?: boolean
          feedpoint_default_posts?: boolean
          feedpoint_default_quests?: boolean
          feedpoint_default_services?: boolean
          fmv_rate_per_half_day?: number
          governance_model?: string
          id?: string
          instagram_url?: string | null
          is_approved?: boolean
          is_deleted?: boolean
          is_draft?: boolean
          is_physical_place?: boolean
          join_page?: Json | null
          join_policy?: Database["public"]["Enums"]["guild_join_policy"]
          joining_fee_credits?: number | null
          linkedin_url?: string | null
          logo_url?: string | null
          member_xp_bonus_percent?: number
          members_only_events?: boolean
          members_only_quests?: boolean
          members_only_voting?: boolean
          membership_benefits_text?: string | null
          membership_commitments_text?: string | null
          membership_duration_months?: number | null
          membership_style?: string
          monthly_fee_credits?: number | null
          monthly_fee_max_credits?: number | null
          name: string
          ocu_default_enabled?: boolean
          public_visibility?: string
          quest_access_default?: string
          quest_access_levels?: NonNullable<Json>
          quest_access_min_level?: string
          quest_access_plans?: string[]
          quest_access_role_ids?: string[]
          redistribution_percent?: number
          requires_application_before_payment?: boolean
          sales_commission_default_pct?: number
          stripe_account_ref?: string | null
          twitter_url?: string | null
          type?: Database["public"]["Enums"]["guild_type"]
          type_chosen_at?: string | null
          universe_visibility?: string
          updated_at?: string
          value_factor?: number
          web_scopes?: string[] | null
          web_tags?: string[] | null
          web_visibility_override?: string
          website_url?: string | null
        }
        Update: {
          abandonment_threshold_days?: number
          allow_agent_crawling?: boolean
          allow_agent_subscription?: boolean
          application_questions?: Json | null
          auto_created_by_agent_id?: string | null
          banner_url?: string | null
          billing_model?: string
          cash_multiplier?: number
          claim_origin_company_id?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          coins_balance?: number
          config_model?: string | null
          created_at?: string
          created_by_user_id?: string | null
          credits_balance?: number
          deleted_at?: string | null
          description?: string | null
          dues_reminder_at?: string | null
          enable_membership?: boolean
          entry_fee_credits?: number | null
          entry_fee_max_credits?: number | null
          euro_membership_enabled?: boolean
          evidence_required_override?: boolean | null
          exit_bad_leaver_decision?: string
          exit_bad_leaver_fmv_pct?: number
          exit_good_leaver_fmv_pct?: number
          exit_graceful_fmv_pct?: number
          featured_order?: number | null
          features_config?: NonNullable<Json>
          feedpoint_default_guilds?: boolean
          feedpoint_default_partner_entities?: boolean
          feedpoint_default_posts?: boolean
          feedpoint_default_quests?: boolean
          feedpoint_default_services?: boolean
          fmv_rate_per_half_day?: number
          governance_model?: string
          id?: string
          instagram_url?: string | null
          is_approved?: boolean
          is_deleted?: boolean
          is_draft?: boolean
          is_physical_place?: boolean
          join_page?: Json | null
          join_policy?: Database["public"]["Enums"]["guild_join_policy"]
          joining_fee_credits?: number | null
          linkedin_url?: string | null
          logo_url?: string | null
          member_xp_bonus_percent?: number
          members_only_events?: boolean
          members_only_quests?: boolean
          members_only_voting?: boolean
          membership_benefits_text?: string | null
          membership_commitments_text?: string | null
          membership_duration_months?: number | null
          membership_style?: string
          monthly_fee_credits?: number | null
          monthly_fee_max_credits?: number | null
          name?: string
          ocu_default_enabled?: boolean
          public_visibility?: string
          quest_access_default?: string
          quest_access_levels?: NonNullable<Json>
          quest_access_min_level?: string
          quest_access_plans?: string[]
          quest_access_role_ids?: string[]
          redistribution_percent?: number
          requires_application_before_payment?: boolean
          sales_commission_default_pct?: number
          stripe_account_ref?: string | null
          twitter_url?: string | null
          type?: Database["public"]["Enums"]["guild_type"]
          type_chosen_at?: string | null
          universe_visibility?: string
          updated_at?: string
          value_factor?: number
          web_scopes?: string[] | null
          web_tags?: string[] | null
          web_visibility_override?: string
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guilds_auto_created_by_agent_id_fkey"
            columns: ["auto_created_by_agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guilds_claim_origin_company_id_fkey"
            columns: ["claim_origin_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      harvest_windows: {
        Row: {
          created_at: string | null
          ends_at: string
          id: string
          is_active: boolean | null
          label: string
          multiplier: number
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          ends_at: string
          id?: string
          is_active?: boolean | null
          label: string
          multiplier?: number
          starts_at: string
        }
        Update: {
          created_at?: string | null
          ends_at?: string
          id?: string
          is_active?: boolean | null
          label?: string
          multiplier?: number
          starts_at?: string
        }
        Relationships: []
      }
      highlighted_quests: {
        Row: {
          created_at: string
          id: string
          quest_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          quest_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          quest_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "highlighted_quests_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      ics_feeds: {
        Row: {
          created_at: string
          filters: Json | null
          id: string
          is_active: boolean
          label: string
          owner_user_id: string
          token: string
          type: Database["public"]["Enums"]["ics_feed_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          filters?: Json | null
          id?: string
          is_active?: boolean
          label?: string
          owner_user_id: string
          token?: string
          type?: Database["public"]["Enums"]["ics_feed_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          filters?: Json | null
          id?: string
          is_active?: boolean
          label?: string
          owner_user_id?: string
          token?: string
          type?: Database["public"]["Enums"]["ics_feed_type"]
          updated_at?: string
        }
        Relationships: []
      }
      integration_drafts: {
        Row: {
          assistant: string | null
          created_at: string
          expires_at: string
          format: string
          held_at: string | null
          id: string
          org_key: string
          payload: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assistant?: string | null
          created_at?: string
          expires_at?: string
          format: string
          held_at?: string | null
          id?: string
          org_key: string
          payload: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          assistant?: string | null
          created_at?: string
          expires_at?: string
          format?: string
          held_at?: string | null
          id?: string
          org_key?: string
          payload?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      integration_origins: {
        Row: {
          awaiting_confirmation: boolean
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          entity_id: string
          entity_type: string
          record_id: string
        }
        ComputedFields: never
        Insert: {
          awaiting_confirmation?: boolean
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          entity_id: string
          entity_type: string
          record_id: string
        }
        Update: {
          awaiting_confirmation?: boolean
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          entity_id?: string
          entity_type?: string
          record_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "integration_origins_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "integration_records"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_records: {
        Row: {
          assistant: string | null
          company_id: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          created: NonNullable<Json>
          format: string
          guild_created: boolean
          guild_id: string | null
          id: string
          validated_at: string
          validated_by: string
          integration_record_origins: {
            awaiting: boolean
            entity_id: string
            entity_type: string
          } | null
        }
        ComputedFields: "integration_record_origins"
        Insert: {
          assistant?: string | null
          company_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created?: NonNullable<Json>
          format: string
          guild_created?: boolean
          guild_id?: string | null
          id?: string
          validated_at?: string
          validated_by: string
        }
        Update: {
          assistant?: string | null
          company_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created?: NonNullable<Json>
          format?: string
          guild_created?: boolean
          guild_id?: string | null
          id?: string
          validated_at?: string
          validated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "integration_records_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_records_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      job_position_territories: {
        Row: {
          id: string
          job_position_id: string
          territory_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          job_position_id: string
          territory_id: string
        }
        Update: {
          id?: string
          job_position_id?: string
          territory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_position_territories_job_position_id_fkey"
            columns: ["job_position_id"]
            isOneToOne: false
            referencedRelation: "job_positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_position_territories_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      job_position_topics: {
        Row: {
          id: string
          job_position_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          job_position_id: string
          topic_id: string
        }
        Update: {
          id?: string
          job_position_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_position_topics_job_position_id_fkey"
            columns: ["job_position_id"]
            isOneToOne: false
            referencedRelation: "job_positions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "job_position_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      job_positions: {
        Row: {
          company_id: string | null
          contract_type: string
          created_at: string
          created_by_user_id: string
          description: string | null
          document_name: string | null
          document_url: string | null
          id: string
          is_active: boolean
          location_text: string | null
          organization_name: string | null
          remote_policy: string | null
          salary_currency: string | null
          salary_max: number | null
          salary_min: number | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id?: string | null
          contract_type?: string
          created_at?: string
          created_by_user_id: string
          description?: string | null
          document_name?: string | null
          document_url?: string | null
          id?: string
          is_active?: boolean
          location_text?: string | null
          organization_name?: string | null
          remote_policy?: string | null
          salary_currency?: string | null
          salary_max?: number | null
          salary_min?: number | null
          title: string
          updated_at?: string
        }
        Update: {
          company_id?: string | null
          contract_type?: string
          created_at?: string
          created_by_user_id?: string
          description?: string | null
          document_name?: string | null
          document_url?: string | null
          id?: string
          is_active?: boolean
          location_text?: string | null
          organization_name?: string | null
          remote_policy?: string | null
          salary_currency?: string | null
          salary_max?: number | null
          salary_min?: number | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_positions_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      journey_step_skips: {
        Row: {
          context_key: string
          created_at: string
          journey: string
          step_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          context_key?: string
          created_at?: string
          journey: string
          step_key: string
          user_id?: string
        }
        Update: {
          context_key?: string
          created_at?: string
          journey?: string
          step_key?: string
          user_id?: string
        }
        Relationships: []
      }
      languages: {
        Row: {
          code: string
          created_at: string
          id: string
          is_enabled: boolean
          name: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          is_enabled?: boolean
          name: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          is_enabled?: boolean
          name?: string
        }
        Relationships: []
      }
      leaderboard_scores: {
        Row: {
          ai_score: number
          collaborator_score: number
          created_at: string
          creator_score: number
          followers_gained: number
          guild_score: number
          helpful_score: number
          id: string
          mentor_score: number
          period_start: string | null
          rising_score: number
          territory_score: number
          time_scope: string
          updated_at: string
          user_id: string
          xp_gained: number
        }
        ComputedFields: never
        Insert: {
          ai_score?: number
          collaborator_score?: number
          created_at?: string
          creator_score?: number
          followers_gained?: number
          guild_score?: number
          helpful_score?: number
          id?: string
          mentor_score?: number
          period_start?: string | null
          rising_score?: number
          territory_score?: number
          time_scope: string
          updated_at?: string
          user_id: string
          xp_gained?: number
        }
        Update: {
          ai_score?: number
          collaborator_score?: number
          created_at?: string
          creator_score?: number
          followers_gained?: number
          guild_score?: number
          helpful_score?: number
          id?: string
          mentor_score?: number
          period_start?: string | null
          rising_score?: number
          territory_score?: number
          time_scope?: string
          updated_at?: string
          user_id?: string
          xp_gained?: number
        }
        Relationships: []
      }
      lesson_completions: {
        Row: {
          completed_at: string
          course_id: string
          lesson_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string
          course_id: string
          lesson_id: string
          user_id: string
        }
        Update: {
          completed_at?: string
          course_id?: string
          lesson_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lesson_completions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lesson_completions_lesson_id_fkey"
            columns: ["lesson_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          content_markdown: string | null
          course_id: string
          created_at: string
          id: string
          is_preview: boolean
          position: number
          title: string
          updated_at: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          content_markdown?: string | null
          course_id: string
          created_at?: string
          id?: string
          is_preview?: boolean
          position?: number
          title: string
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          content_markdown?: string | null
          course_id?: string
          created_at?: string
          id?: string
          is_preview?: boolean
          position?: number
          title?: string
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lessons_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      methodologies: {
        Row: {
          audiences: string[]
          catalog_guild_id: string | null
          cover_image_url: string | null
          created_at: string
          created_by: string | null
          current_version: number
          description: string | null
          description_i18n: NonNullable<Json>
          detached_from_id: string | null
          id: string
          is_deleted: boolean
          license: string
          parent_id: string | null
          publisher_company_id: string | null
          publisher_guild_id: string | null
          slug: string
          source_language: string
          source_quest_id: string | null
          summary: string | null
          summary_i18n: NonNullable<Json>
          title: string
          title_i18n: NonNullable<Json>
          translation_review: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audiences?: string[]
          catalog_guild_id?: string | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          current_version?: number
          description?: string | null
          description_i18n?: NonNullable<Json>
          detached_from_id?: string | null
          id?: string
          is_deleted?: boolean
          license?: string
          parent_id?: string | null
          publisher_company_id?: string | null
          publisher_guild_id?: string | null
          slug: string
          source_language?: string
          source_quest_id?: string | null
          summary?: string | null
          summary_i18n?: NonNullable<Json>
          title: string
          title_i18n?: NonNullable<Json>
          translation_review?: string[]
          updated_at?: string
        }
        Update: {
          audiences?: string[]
          catalog_guild_id?: string | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          current_version?: number
          description?: string | null
          description_i18n?: NonNullable<Json>
          detached_from_id?: string | null
          id?: string
          is_deleted?: boolean
          license?: string
          parent_id?: string | null
          publisher_company_id?: string | null
          publisher_guild_id?: string | null
          slug?: string
          source_language?: string
          source_quest_id?: string | null
          summary?: string | null
          summary_i18n?: NonNullable<Json>
          title?: string
          title_i18n?: NonNullable<Json>
          translation_review?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "methodologies_catalog_guild_id_fkey"
            columns: ["catalog_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "methodologies_detached_from_id_fkey"
            columns: ["detached_from_id"]
            isOneToOne: false
            referencedRelation: "methodologies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "methodologies_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "methodologies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "methodologies_publisher_company_id_fkey"
            columns: ["publisher_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "methodologies_publisher_guild_id_fkey"
            columns: ["publisher_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "methodologies_source_quest_id_fkey"
            columns: ["source_quest_id"]
            isOneToOne: true
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      methodology_documents: {
        Row: {
          added_by: string | null
          created_at: string
          excerpt: string | null
          id: string
          is_deleted: boolean
          kind: string
          license: string
          methodology_id: string
          storage_path: string | null
          title: string
          url: string | null
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          is_deleted?: boolean
          kind: string
          license?: string
          methodology_id: string
          storage_path?: string | null
          title: string
          url?: string | null
        }
        Update: {
          added_by?: string | null
          created_at?: string
          excerpt?: string | null
          id?: string
          is_deleted?: boolean
          kind?: string
          license?: string
          methodology_id?: string
          storage_path?: string | null
          title?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "methodology_documents_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "methodologies"
            referencedColumns: ["id"]
          },
        ]
      }
      methodology_entity_uses: {
        Row: {
          created_at: string
          declared_by: string | null
          entity_id: string
          entity_type: string
          id: string
          methodology_id: string
          note: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          declared_by?: string | null
          entity_id: string
          entity_type: string
          id?: string
          methodology_id: string
          note?: string | null
        }
        Update: {
          created_at?: string
          declared_by?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          methodology_id?: string
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "methodology_entity_uses_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "methodologies"
            referencedColumns: ["id"]
          },
        ]
      }
      methodology_facet_values: {
        Row: {
          code: string
          kind: string
          methodology_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          kind: string
          methodology_id: string
        }
        Update: {
          code?: string
          kind?: string
          methodology_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "methodology_facet_values_kind_code_fkey"
            columns: ["kind", "code"]
            isOneToOne: false
            referencedRelation: "methodology_facets"
            referencedColumns: ["kind", "code"]
          },
          {
            foreignKeyName: "methodology_facet_values_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "methodologies"
            referencedColumns: ["id"]
          },
        ]
      }
      methodology_facets: {
        Row: {
          code: string
          kind: string
          label_i18n: NonNullable<Json>
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          code: string
          kind: string
          label_i18n: NonNullable<Json>
          sort_order?: number
        }
        Update: {
          code?: string
          kind?: string
          label_i18n?: NonNullable<Json>
          sort_order?: number
        }
        Relationships: []
      }
      methodology_practitioners: {
        Row: {
          created_at: string
          id: string
          methodology_id: string
          note: string | null
          recognised_at: string | null
          recognised_by: string | null
          service_id: string | null
          show_on_entities: boolean
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          methodology_id: string
          note?: string | null
          recognised_at?: string | null
          recognised_by?: string | null
          service_id?: string | null
          show_on_entities?: boolean
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          methodology_id?: string
          note?: string | null
          recognised_at?: string | null
          recognised_by?: string | null
          service_id?: string | null
          show_on_entities?: boolean
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "methodology_practitioners_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "methodologies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "methodology_practitioners_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      methodology_stewards: {
        Row: {
          added_by: string | null
          created_at: string
          methodology_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          methodology_id: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          methodology_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "methodology_stewards_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "methodologies"
            referencedColumns: ["id"]
          },
        ]
      }
      methodology_topics: {
        Row: {
          methodology_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          methodology_id: string
          topic_id: string
        }
        Update: {
          methodology_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "methodology_topics_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "methodologies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "methodology_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      methodology_versions: {
        Row: {
          audiences: string[]
          cover_image_url: string | null
          created_at: string
          description: string | null
          description_i18n: NonNullable<Json>
          edited_by: string | null
          facets: NonNullable<Json>
          id: string
          language: string | null
          license: string
          methodology_id: string
          note: string | null
          source_language: string
          summary: string | null
          summary_i18n: NonNullable<Json>
          title: string
          title_i18n: NonNullable<Json>
          topic_ids: string[]
          translation_review: string[]
          version: number
        }
        ComputedFields: never
        Insert: {
          audiences?: string[]
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          description_i18n?: NonNullable<Json>
          edited_by?: string | null
          facets?: NonNullable<Json>
          id?: string
          language?: string | null
          license: string
          methodology_id: string
          note?: string | null
          source_language?: string
          summary?: string | null
          summary_i18n?: NonNullable<Json>
          title: string
          title_i18n?: NonNullable<Json>
          topic_ids?: string[]
          translation_review?: string[]
          version: number
        }
        Update: {
          audiences?: string[]
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          description_i18n?: NonNullable<Json>
          edited_by?: string | null
          facets?: NonNullable<Json>
          id?: string
          language?: string | null
          license?: string
          methodology_id?: string
          note?: string | null
          source_language?: string
          summary?: string | null
          summary_i18n?: NonNullable<Json>
          title?: string
          title_i18n?: NonNullable<Json>
          topic_ids?: string[]
          translation_review?: string[]
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "methodology_versions_methodology_id_fkey"
            columns: ["methodology_id"]
            isOneToOne: false
            referencedRelation: "methodologies"
            referencedColumns: ["id"]
          },
        ]
      }
      milestones: {
        Row: {
          code: string
          created_at: string
          description: string | null
          icon: string | null
          id: string
          is_enabled: boolean
          persona_visibility: string
          phase: string
          reward_amount: number | null
          reward_type: string
          sort_order: number
          subtitle: string | null
          title: string
          trigger_config: Json | null
          trigger_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_enabled?: boolean
          persona_visibility?: string
          phase?: string
          reward_amount?: number | null
          reward_type?: string
          sort_order?: number
          subtitle?: string | null
          title: string
          trigger_config?: Json | null
          trigger_type?: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          description?: string | null
          icon?: string | null
          id?: string
          is_enabled?: boolean
          persona_visibility?: string
          phase?: string
          reward_amount?: number | null
          reward_type?: string
          sort_order?: number
          subtitle?: string | null
          title?: string
          trigger_config?: Json | null
          trigger_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      mission_agreements: {
        Row: {
          amount_accepted: number
          base_commission_percentage: number
          collaborator_user_id: string
          commission_amount: number
          created_at: string
          credit_reduction_percentage: number
          credits_spent_for_reduction: number
          final_commission_percentage: number
          id: string
          owner_user_id: string
          payment_status: string
          payment_type: string
          payout_amount: number
          plan_discount_percentage: number
          proposal_id: string | null
          quest_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_accepted: number
          base_commission_percentage: number
          collaborator_user_id: string
          commission_amount: number
          created_at?: string
          credit_reduction_percentage?: number
          credits_spent_for_reduction?: number
          final_commission_percentage: number
          id?: string
          owner_user_id: string
          payment_status?: string
          payment_type?: string
          payout_amount: number
          plan_discount_percentage?: number
          proposal_id?: string | null
          quest_id: string
          updated_at?: string
        }
        Update: {
          amount_accepted?: number
          base_commission_percentage?: number
          collaborator_user_id?: string
          commission_amount?: number
          created_at?: string
          credit_reduction_percentage?: number
          credits_spent_for_reduction?: number
          final_commission_percentage?: number
          id?: string
          owner_user_id?: string
          payment_status?: string
          payment_type?: string
          payout_amount?: number
          plan_discount_percentage?: number
          proposal_id?: string | null
          quest_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mission_agreements_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "quest_proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mission_agreements_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      monetized_action_types: {
        Row: {
          base_price: number
          code: string
          created_at: string
          default_sensitivity: Database["public"]["Enums"]["content_sensitivity"]
          id: string
          label: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_price?: number
          code: string
          created_at?: string
          default_sensitivity?: Database["public"]["Enums"]["content_sensitivity"]
          id?: string
          label: string
          updated_at?: string
        }
        Update: {
          base_price?: number
          code?: string
          created_at?: string
          default_sensitivity?: Database["public"]["Enums"]["content_sensitivity"]
          id?: string
          label?: string
          updated_at?: string
        }
        Relationships: []
      }
      natural_system_data_points: {
        Row: {
          created_at: string
          id: string
          metric: string
          natural_system_id: string
          recorded_at: string
          source: string | null
          unit: string | null
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          metric: string
          natural_system_id: string
          recorded_at?: string
          source?: string | null
          unit?: string | null
          value: number
        }
        Update: {
          created_at?: string
          id?: string
          metric?: string
          natural_system_id?: string
          recorded_at?: string
          source?: string | null
          unit?: string | null
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "natural_system_data_points_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
        ]
      }
      natural_system_health_snapshots: {
        Row: {
          health_index: number
          id: string
          natural_system_id: string
          recorded_at: string
          resilience_index: number
        }
        ComputedFields: never
        Insert: {
          health_index: number
          id?: string
          natural_system_id: string
          recorded_at?: string
          resilience_index: number
        }
        Update: {
          health_index?: number
          id?: string
          natural_system_id?: string
          recorded_at?: string
          resilience_index?: number
        }
        Relationships: [
          {
            foreignKeyName: "natural_system_health_snapshots_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
        ]
      }
      natural_system_ids: {
        Row: {
          external_id: string
          natural_system_id: string
        }
        ComputedFields: never
        Insert: {
          external_id: string
          natural_system_id: string
        }
        Update: {
          external_id?: string
          natural_system_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "natural_system_ids_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
        ]
      }
      natural_system_indicators: {
        Row: {
          computed_at: string
          id: string
          indicator: string
          natural_system_id: string
          value: number
        }
        ComputedFields: never
        Insert: {
          computed_at?: string
          id?: string
          indicator: string
          natural_system_id: string
          value: number
        }
        Update: {
          computed_at?: string
          id?: string
          indicator?: string
          natural_system_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "natural_system_indicators_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
        ]
      }
      natural_system_links: {
        Row: {
          created_at: string
          id: string
          linked_id: string
          linked_type: Database["public"]["Enums"]["ns_link_type"]
          linked_via: string
          natural_system_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          linked_id: string
          linked_type: Database["public"]["Enums"]["ns_link_type"]
          linked_via?: string
          natural_system_id: string
        }
        Update: {
          created_at?: string
          id?: string
          linked_id?: string
          linked_type?: Database["public"]["Enums"]["ns_link_type"]
          linked_via?: string
          natural_system_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "natural_system_links_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
        ]
      }
      natural_systems: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          description: string | null
          external_data_links: Json | null
          geo_shape: Json | null
          health_index: number | null
          id: string
          is_deleted: boolean
          kingdom: Database["public"]["Enums"]["natural_system_kingdom"]
          live_config: Json | null
          location_text: string | null
          name: string
          picture_url: string | null
          regenerative_potential: number | null
          resilience_index: number | null
          seasonal_cycle: Json | null
          source_url: string | null
          stress_signals: Json | null
          system_type: Database["public"]["Enums"]["natural_system_type_v2"]
          tags: string[] | null
          territory_id: string | null
          type: Database["public"]["Enums"]["natural_system_type"]
          updated_at: string
          wikidata_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          description?: string | null
          external_data_links?: Json | null
          geo_shape?: Json | null
          health_index?: number | null
          id?: string
          is_deleted?: boolean
          kingdom?: Database["public"]["Enums"]["natural_system_kingdom"]
          live_config?: Json | null
          location_text?: string | null
          name: string
          picture_url?: string | null
          regenerative_potential?: number | null
          resilience_index?: number | null
          seasonal_cycle?: Json | null
          source_url?: string | null
          stress_signals?: Json | null
          system_type?: Database["public"]["Enums"]["natural_system_type_v2"]
          tags?: string[] | null
          territory_id?: string | null
          type?: Database["public"]["Enums"]["natural_system_type"]
          updated_at?: string
          wikidata_id?: string | null
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          description?: string | null
          external_data_links?: Json | null
          geo_shape?: Json | null
          health_index?: number | null
          id?: string
          is_deleted?: boolean
          kingdom?: Database["public"]["Enums"]["natural_system_kingdom"]
          live_config?: Json | null
          location_text?: string | null
          name?: string
          picture_url?: string | null
          regenerative_potential?: number | null
          resilience_index?: number | null
          seasonal_cycle?: Json | null
          source_url?: string | null
          stress_signals?: Json | null
          system_type?: Database["public"]["Enums"]["natural_system_type_v2"]
          tags?: string[] | null
          territory_id?: string | null
          type?: Database["public"]["Enums"]["natural_system_type"]
          updated_at?: string
          wikidata_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "natural_systems_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      need_suggestion_optouts: {
        Row: {
          decided_at: string
          decided_by: string | null
          quest_id: string
        }
        ComputedFields: never
        Insert: {
          decided_at?: string
          decided_by?: string | null
          quest_id: string
        }
        Update: {
          decided_at?: string
          decided_by?: string | null
          quest_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "need_suggestion_optouts_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: true
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      need_suggestions: {
        Row: {
          category: string
          created_at: string
          id: string
          kind: string
          label: string
          label_i18n: NonNullable<Json>
          priority: number
          quest_id: string
          quest_need_id: string | null
          reason: string | null
          reason_i18n: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          created_at?: string
          id?: string
          kind?: string
          label: string
          label_i18n?: NonNullable<Json>
          priority?: number
          quest_id: string
          quest_need_id?: string | null
          reason?: string | null
          reason_i18n?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          kind?: string
          label?: string
          label_i18n?: NonNullable<Json>
          priority?: number
          quest_id?: string
          quest_need_id?: string | null
          reason?: string | null
          reason_i18n?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "need_suggestions_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "need_suggestions_quest_need_id_fkey"
            columns: ["quest_need_id"]
            isOneToOne: false
            referencedRelation: "quest_needs"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_preferences: {
        Row: {
          channel_email_enabled: boolean
          channel_in_app_enabled: boolean
          created_at: string
          digest_frequency: string
          email_opportunity_matches: boolean
          id: string
          instant_email_for_bookings: boolean
          instant_email_for_invites: boolean
          last_digest_sent_at: string | null
          notification_frequency: string
          notify_abuse_reports: boolean
          notify_ai_flagged_content: boolean
          notify_booking_status_changes: boolean
          notify_bookings_and_cancellations: boolean
          notify_co_host_changes: boolean
          notify_comments_and_upvotes: boolean
          notify_daily_digest_email: boolean
          notify_daily_digest_in_app: boolean
          notify_direct_messages_email: boolean | null
          notify_direct_messages_in_app: boolean
          notify_entity_updates_from_followed: boolean
          notify_events_and_courses: boolean
          notify_follower_activity: boolean
          notify_invitations_to_units: boolean
          notify_mentions: boolean
          notify_new_bug_reports: boolean
          notify_new_courses_from_followed: boolean
          notify_new_events_from_followed: boolean
          notify_new_join_requests_guilds: boolean
          notify_new_join_requests_pods: boolean
          notify_new_members_in_my_units: boolean
          notify_new_partnership_requests: boolean
          notify_new_posts_from_followed: boolean
          notify_new_quests_from_followed: boolean
          notify_new_services_from_followed: boolean
          notify_new_user_registrations: boolean
          notify_opportunity_matches: boolean
          notify_payments_and_shares: boolean
          notify_quest_updates_and_comments: boolean
          notify_quest_updates_from_followed: boolean
          notify_system_errors: boolean
          notify_xp_and_achievements: boolean
          push_enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel_email_enabled?: boolean
          channel_in_app_enabled?: boolean
          created_at?: string
          digest_frequency?: string
          email_opportunity_matches?: boolean
          id?: string
          instant_email_for_bookings?: boolean
          instant_email_for_invites?: boolean
          last_digest_sent_at?: string | null
          notification_frequency?: string
          notify_abuse_reports?: boolean
          notify_ai_flagged_content?: boolean
          notify_booking_status_changes?: boolean
          notify_bookings_and_cancellations?: boolean
          notify_co_host_changes?: boolean
          notify_comments_and_upvotes?: boolean
          notify_daily_digest_email?: boolean
          notify_daily_digest_in_app?: boolean
          notify_direct_messages_email?: boolean | null
          notify_direct_messages_in_app?: boolean
          notify_entity_updates_from_followed?: boolean
          notify_events_and_courses?: boolean
          notify_follower_activity?: boolean
          notify_invitations_to_units?: boolean
          notify_mentions?: boolean
          notify_new_bug_reports?: boolean
          notify_new_courses_from_followed?: boolean
          notify_new_events_from_followed?: boolean
          notify_new_join_requests_guilds?: boolean
          notify_new_join_requests_pods?: boolean
          notify_new_members_in_my_units?: boolean
          notify_new_partnership_requests?: boolean
          notify_new_posts_from_followed?: boolean
          notify_new_quests_from_followed?: boolean
          notify_new_services_from_followed?: boolean
          notify_new_user_registrations?: boolean
          notify_opportunity_matches?: boolean
          notify_payments_and_shares?: boolean
          notify_quest_updates_and_comments?: boolean
          notify_quest_updates_from_followed?: boolean
          notify_system_errors?: boolean
          notify_xp_and_achievements?: boolean
          push_enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          channel_email_enabled?: boolean
          channel_in_app_enabled?: boolean
          created_at?: string
          digest_frequency?: string
          email_opportunity_matches?: boolean
          id?: string
          instant_email_for_bookings?: boolean
          instant_email_for_invites?: boolean
          last_digest_sent_at?: string | null
          notification_frequency?: string
          notify_abuse_reports?: boolean
          notify_ai_flagged_content?: boolean
          notify_booking_status_changes?: boolean
          notify_bookings_and_cancellations?: boolean
          notify_co_host_changes?: boolean
          notify_comments_and_upvotes?: boolean
          notify_daily_digest_email?: boolean
          notify_daily_digest_in_app?: boolean
          notify_direct_messages_email?: boolean | null
          notify_direct_messages_in_app?: boolean
          notify_entity_updates_from_followed?: boolean
          notify_events_and_courses?: boolean
          notify_follower_activity?: boolean
          notify_invitations_to_units?: boolean
          notify_mentions?: boolean
          notify_new_bug_reports?: boolean
          notify_new_courses_from_followed?: boolean
          notify_new_events_from_followed?: boolean
          notify_new_join_requests_guilds?: boolean
          notify_new_join_requests_pods?: boolean
          notify_new_members_in_my_units?: boolean
          notify_new_partnership_requests?: boolean
          notify_new_posts_from_followed?: boolean
          notify_new_quests_from_followed?: boolean
          notify_new_services_from_followed?: boolean
          notify_new_user_registrations?: boolean
          notify_opportunity_matches?: boolean
          notify_payments_and_shares?: boolean
          notify_quest_updates_and_comments?: boolean
          notify_quest_updates_from_followed?: boolean
          notify_system_errors?: boolean
          notify_xp_and_achievements?: boolean
          push_enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string | null
          created_at: string
          data: Json | null
          deep_link_url: string | null
          id: string
          is_read: boolean
          related_entity_id: string | null
          related_entity_type: string | null
          sender_user_id: string | null
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          data?: Json | null
          deep_link_url?: string | null
          id?: string
          is_read?: boolean
          related_entity_id?: string | null
          related_entity_type?: string | null
          sender_user_id?: string | null
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          data?: Json | null
          deep_link_url?: string | null
          id?: string
          is_read?: boolean
          related_entity_id?: string | null
          related_entity_type?: string | null
          sender_user_id?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      opportunity_feedback: {
        Row: {
          created_at: string
          match_id: string
          user_id: string
          verdict: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          match_id: string
          user_id: string
          verdict: string
        }
        Update: {
          created_at?: string
          match_id?: string
          user_id?: string
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_feedback_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "opportunity_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunity_match_pings: {
        Row: {
          created_at: string
          match_id: string
          side: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          match_id: string
          side: string
          user_id: string
        }
        Update: {
          created_at?: string
          match_id?: string
          side?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_match_pings_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "opportunity_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunity_matches: {
        Row: {
          capability_id: string
          created_at: string
          id: string
          need_id: string
          quest_id: string
          reason_en: string | null
          reason_fr: string | null
          score: number
          similarity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          capability_id: string
          created_at?: string
          id?: string
          need_id: string
          quest_id: string
          reason_en?: string | null
          reason_fr?: string | null
          score: number
          similarity: number
          updated_at?: string
        }
        Update: {
          capability_id?: string
          created_at?: string
          id?: string
          need_id?: string
          quest_id?: string
          reason_en?: string | null
          reason_fr?: string | null
          score?: number
          similarity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_matches_capability_id_fkey"
            columns: ["capability_id"]
            isOneToOne: false
            referencedRelation: "capabilities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunity_matches_need_id_fkey"
            columns: ["need_id"]
            isOneToOne: false
            referencedRelation: "opportunity_needs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunity_matches_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunity_needs: {
        Row: {
          category: string
          content_hash: string
          embedding: string | null
          id: string
          kind: string
          label: string
          matched_at: string | null
          quest_id: string
          source: string
          source_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          content_hash: string
          embedding?: string | null
          id?: string
          kind?: string
          label: string
          matched_at?: string | null
          quest_id: string
          source: string
          source_id: string
          updated_at?: string
        }
        Update: {
          category?: string
          content_hash?: string
          embedding?: string | null
          id?: string
          kind?: string
          label?: string
          matched_at?: string | null
          quest_id?: string
          source?: string
          source_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_needs_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunity_outcomes: {
        Row: {
          capability_id: string | null
          capability_label: string | null
          created_at: string
          helper_id: string
          helper_type: string
          id: string
          marked_by: string
          match_id: string | null
          need_category: string | null
          need_label: string
          note: string | null
          quest_id: string
          trust_given: boolean
        }
        ComputedFields: never
        Insert: {
          capability_id?: string | null
          capability_label?: string | null
          created_at?: string
          helper_id: string
          helper_type: string
          id?: string
          marked_by: string
          match_id?: string | null
          need_category?: string | null
          need_label: string
          note?: string | null
          quest_id: string
          trust_given?: boolean
        }
        Update: {
          capability_id?: string | null
          capability_label?: string | null
          created_at?: string
          helper_id?: string
          helper_type?: string
          id?: string
          marked_by?: string
          match_id?: string | null
          need_category?: string | null
          need_label?: string
          note?: string | null
          quest_id?: string
          trust_given?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_outcomes_capability_id_fkey"
            columns: ["capability_id"]
            isOneToOne: false
            referencedRelation: "capabilities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunity_outcomes_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "opportunity_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunity_outcomes_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      opportunity_ping_state: {
        Row: {
          id: boolean
          since: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          since?: string
        }
        Update: {
          id?: boolean
          since?: string
        }
        Relationships: []
      }
      opportunity_requests: {
        Row: {
          conversation_id: string | null
          created_at: string
          id: string
          match_id: string
          message_id: string | null
          recipient_id: string
          requester_id: string
        }
        ComputedFields: never
        Insert: {
          conversation_id?: string | null
          created_at?: string
          id?: string
          match_id: string
          message_id?: string | null
          recipient_id: string
          requester_id: string
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          id?: string
          match_id?: string
          message_id?: string | null
          recipient_id?: string
          requester_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunity_requests_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "opportunity_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      pack_roles_conversion_backup: {
        Row: {
          badge_codes: string[]
          converted_at: string
          guild_id: string
          plan_code: string
        }
        ComputedFields: never
        Insert: {
          badge_codes: string[]
          converted_at?: string
          guild_id: string
          plan_code: string
        }
        Update: {
          badge_codes?: string[]
          converted_at?: string
          guild_id?: string
          plan_code?: string
        }
        Relationships: []
      }
      partnerships: {
        Row: {
          created_at: string
          created_by_user_id: string
          from_entity_id: string
          from_entity_type: string
          id: string
          notes: string | null
          partnership_type: string | null
          status: string
          to_entity_id: string
          to_entity_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id: string
          from_entity_id: string
          from_entity_type: string
          id?: string
          notes?: string | null
          partnership_type?: string | null
          status?: string
          to_entity_id: string
          to_entity_type: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_user_id?: string
          from_entity_id?: string
          from_entity_type?: string
          id?: string
          notes?: string | null
          partnership_type?: string | null
          status?: string
          to_entity_id?: string
          to_entity_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      personal_tasks: {
        Row: {
          converted_to_quest_id: string | null
          converted_to_subtask_id: string | null
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          priority: string
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          converted_to_quest_id?: string | null
          converted_to_subtask_id?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: string
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          converted_to_quest_id?: string | null
          converted_to_subtask_id?: string | null
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_tasks_converted_to_quest_id_fkey"
            columns: ["converted_to_quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personal_tasks_converted_to_subtask_id_fkey"
            columns: ["converted_to_subtask_id"]
            isOneToOne: false
            referencedRelation: "quest_subtasks"
            referencedColumns: ["id"]
          },
        ]
      }
      pi_conversations: {
        Row: {
          context_id: string | null
          context_type: string | null
          created_at: string
          id: string
          is_active: boolean
          messages: Json | null
          model_id: string | null
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          context_id?: string | null
          context_type?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          messages?: Json | null
          model_id?: string | null
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          context_id?: string | null
          context_type?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          messages?: Json | null
          model_id?: string | null
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pi_memories: {
        Row: {
          created_at: string
          expires_at: string | null
          id: string
          key: string
          session_id: string | null
          tier: string
          updated_at: string
          user_id: string
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string | null
          id?: string
          key: string
          session_id?: string | null
          tier: string
          updated_at?: string
          user_id: string
          value: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          id?: string
          key?: string
          session_id?: string | null
          tier?: string
          updated_at?: string
          user_id?: string
          value?: string
        }
        Relationships: []
      }
      pi_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          metadata: Json | null
          role: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          metadata?: Json | null
          role: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          metadata?: Json | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "pi_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "pi_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      pi_news_seen: {
        Row: {
          seen_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          seen_at?: string
          user_id: string
        }
        Update: {
          seen_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pi_tool_logs: {
        Row: {
          conversation_id: string | null
          created_at: string
          id: string
          params: Json | null
          result: Json | null
          tool_name: string
        }
        ComputedFields: never
        Insert: {
          conversation_id?: string | null
          created_at?: string
          id?: string
          params?: Json | null
          result?: Json | null
          tool_name: string
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          id?: string
          params?: Json | null
          result?: Json | null
          tool_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "pi_tool_logs_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "pi_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      pi_triggers: {
        Row: {
          created_at: string
          delivered_at: string | null
          id: string
          status: string
          trigger_data: Json | null
          trigger_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivered_at?: string | null
          id?: string
          status?: string
          trigger_data?: Json | null
          trigger_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          delivered_at?: string | null
          id?: string
          status?: string
          trigger_data?: Json | null
          trigger_type?: string
          user_id?: string
        }
        Relationships: []
      }
      plan_extra_allowances: {
        Row: {
          consumed_at: string | null
          consumed_entity_id: string | null
          cost_credits: number
          created_at: string
          credit_transaction_id: string | null
          id: string
          kind: string
          request_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          consumed_entity_id?: string | null
          cost_credits: number
          created_at?: string
          credit_transaction_id?: string | null
          id?: string
          kind: string
          request_id: string
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          consumed_entity_id?: string | null
          cost_credits?: number
          created_at?: string
          credit_transaction_id?: string | null
          id?: string
          kind?: string
          request_id?: string
          user_id?: string
        }
        Relationships: []
      }
      platform_agents: {
        Row: {
          agent_id: string
          created_at: string
          key: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          key: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          key?: string
        }
        Relationships: []
      }
      platform_commission_settings: {
        Row: {
          apply_plan_discount: boolean
          commission_mode: string
          discount_stacking: string
          flat_percent: number
          floor_percent: number
          id: boolean
          member_discount_percent: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          apply_plan_discount?: boolean
          commission_mode?: string
          discount_stacking?: string
          flat_percent?: number
          floor_percent?: number
          id?: boolean
          member_discount_percent?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          apply_plan_discount?: boolean
          commission_mode?: string
          discount_stacking?: string
          flat_percent?: number
          floor_percent?: number
          id?: boolean
          member_discount_percent?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      pod_applications: {
        Row: {
          admin_note: string | null
          answers: Json | null
          applicant_user_id: string
          created_at: string
          id: string
          pod_id: string
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          status: Database["public"]["Enums"]["guild_application_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          answers?: Json | null
          applicant_user_id: string
          created_at?: string
          id?: string
          pod_id: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: Database["public"]["Enums"]["guild_application_status"]
          updated_at?: string
        }
        Update: {
          admin_note?: string | null
          answers?: Json | null
          applicant_user_id?: string
          created_at?: string
          id?: string
          pod_id?: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: Database["public"]["Enums"]["guild_application_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pod_applications_pod_id_fkey"
            columns: ["pod_id"]
            isOneToOne: false
            referencedRelation: "pods"
            referencedColumns: ["id"]
          },
        ]
      }
      pod_members: {
        Row: {
          id: string
          joined_at: string
          pod_id: string
          role: Database["public"]["Enums"]["pod_member_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          joined_at?: string
          pod_id: string
          role?: Database["public"]["Enums"]["pod_member_role"]
          user_id: string
        }
        Update: {
          id?: string
          joined_at?: string
          pod_id?: string
          role?: Database["public"]["Enums"]["pod_member_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pod_members_pod_id_fkey"
            columns: ["pod_id"]
            isOneToOne: false
            referencedRelation: "pods"
            referencedColumns: ["id"]
          },
        ]
      }
      pod_territories: {
        Row: {
          id: string
          is_primary: boolean
          pod_id: string
          relation_type: string
          territory_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_primary?: boolean
          pod_id: string
          relation_type?: string
          territory_id: string
        }
        Update: {
          id?: string
          is_primary?: boolean
          pod_id?: string
          relation_type?: string
          territory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pod_territories_pod_id_fkey"
            columns: ["pod_id"]
            isOneToOne: false
            referencedRelation: "pods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pod_territories_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      pods: {
        Row: {
          application_questions: Json | null
          created_at: string
          creator_id: string
          deleted_at: string | null
          description: string | null
          end_date: string | null
          id: string
          image_url: string | null
          is_deleted: boolean
          is_draft: boolean
          join_policy: Database["public"]["Enums"]["guild_join_policy"]
          name: string
          quest_id: string | null
          start_date: string | null
          topic_id: string | null
          type: Database["public"]["Enums"]["pod_type"]
          universe_visibility: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          application_questions?: Json | null
          created_at?: string
          creator_id: string
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          is_draft?: boolean
          join_policy?: Database["public"]["Enums"]["guild_join_policy"]
          name: string
          quest_id?: string | null
          start_date?: string | null
          topic_id?: string | null
          type?: Database["public"]["Enums"]["pod_type"]
          universe_visibility?: string
          updated_at?: string
        }
        Update: {
          application_questions?: Json | null
          created_at?: string
          creator_id?: string
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          is_draft?: boolean
          join_policy?: Database["public"]["Enums"]["guild_join_policy"]
          name?: string
          quest_id?: string | null
          start_date?: string | null
          topic_id?: string | null
          type?: Database["public"]["Enums"]["pod_type"]
          universe_visibility?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pods_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pods_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      post_attachments: {
        Row: {
          created_at: string
          embed_meta: Json | null
          embed_provider: string | null
          file_name: string | null
          file_size_bytes: number | null
          id: string
          mime_type: string | null
          post_id: string
          sort_order: number
          thumbnail_url: string | null
          type: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          embed_meta?: Json | null
          embed_provider?: string | null
          file_name?: string | null
          file_size_bytes?: number | null
          id?: string
          mime_type?: string | null
          post_id: string
          sort_order?: number
          thumbnail_url?: string | null
          type: string
          url: string
        }
        Update: {
          created_at?: string
          embed_meta?: Json | null
          embed_provider?: string | null
          file_name?: string | null
          file_size_bytes?: number | null
          id?: string
          mime_type?: string | null
          post_id?: string
          sort_order?: number
          thumbnail_url?: string | null
          type?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_attachments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_territories: {
        Row: {
          created_at: string
          id: string
          post_id: string
          territory_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          territory_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          territory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_territories_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_territories_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      post_topics: {
        Row: {
          created_at: string
          id: string
          post_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          topic_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_topics_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      post_upvotes: {
        Row: {
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_upvotes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "feed_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_masked_items: {
        Row: {
          created_at: string
          id: string
          target_id: string
          target_name: string | null
          target_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          target_id: string
          target_name?: string | null
          target_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          target_id?: string
          target_name?: string | null
          target_type?: string
          user_id?: string
        }
        Relationships: []
      }
      profile_signal_types: {
        Row: {
          code: string
          examples: string
          label_en: string
          label_fr: string
          use_case: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          code: string
          examples?: string
          label_en: string
          label_fr: string
          use_case: string
          weight: number
        }
        Update: {
          code?: string
          examples?: string
          label_en?: string
          label_fr?: string
          use_case?: string
          weight?: number
        }
        Relationships: []
      }
      profile_signals: {
        Row: {
          confirmed_at: string | null
          created_at: string
          evidence: string | null
          expires_at: string
          id: string
          signal_type: string
          source: string
          user_id: string
          value: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          confirmed_at?: string | null
          created_at?: string
          evidence?: string | null
          expires_at?: string
          id?: string
          signal_type: string
          source: string
          user_id: string
          value: string
          weight: number
        }
        Update: {
          confirmed_at?: string | null
          created_at?: string
          evidence?: string | null
          expires_at?: string
          id?: string
          signal_type?: string
          source?: string
          user_id?: string
          value?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "profile_signals_signal_type_fkey"
            columns: ["signal_type"]
            isOneToOne: false
            referencedRelation: "profile_signal_types"
            referencedColumns: ["code"]
          },
        ]
      }
      profiles: {
        Row: {
          agent_interactions_reset_at: string | null
          agent_interactions_this_month: number | null
          allow_wall_comments: boolean
          avatar_url: string | null
          bio: string | null
          biopoints_balance: number
          coins_balance: number
          community_xp: number
          confirmed_use_cases: string[] | null
          contribution_index: number
          created_at: string
          credits_balance: number
          ctg_balance: number
          current_path: string | null
          current_plan_code: string | null
          default_give_back_guild_id: string | null
          default_give_back_target_type: string
          demurrage_exempt: boolean
          dismissed_hints: string[]
          email: string
          featured_order: number | null
          feedpoint_default_guilds: boolean
          feedpoint_default_partner_entities: boolean
          feedpoint_default_posts: boolean
          feedpoint_default_quests: boolean
          feedpoint_default_services: boolean
          filter_by_houses: boolean
          governance_weight: number
          has_completed_onboarding: boolean
          headline: string | null
          id: string
          instagram_url: string | null
          is_agent: boolean
          is_cooperative_member: boolean
          last_ctg_demurrage_at: string | null
          last_demurrage_at: string | null
          last_milestone_popup_at: string | null
          last_xp_recalculated_at: string | null
          lifetime_credits_earned: number
          lifetime_credits_faded: number
          lifetime_credits_spent: number
          linkedin_url: string | null
          location: string | null
          maker_xp: number
          milestone_popups_enabled: boolean
          name: string
          onboarding_intent: string | null
          onboarding_skipped: boolean
          path_step: number | null
          persona_confidence: number | null
          persona_source: string | null
          persona_type: string
          preferred_language: string | null
          public_visibility: string
          pulse_nudge_sent: boolean
          resource_catalyst_xp: number
          role: string
          stewardship_xp: number
          stripe_account_id: string | null
          stripe_connect_account_id: string | null
          stripe_connect_onboarded: boolean
          stripe_onboarding_complete: boolean
          tech_commons_xp: number
          total_shares_a: number
          total_shares_b: number
          trust_xp_granted_this_month: number
          trust_xp_month_key: string
          twitter_url: string | null
          updated_at: string
          use_cases_confirmed_at: string | null
          user_id: string
          web_scopes: string[]
          web_tags: string[]
          website_url: string | null
          xp: number
          xp_level: number
          xp_pending: number
          xp_recent_12m: number
          xp_total: number
        }
        ComputedFields: never
        Insert: {
          agent_interactions_reset_at?: string | null
          agent_interactions_this_month?: number | null
          allow_wall_comments?: boolean
          avatar_url?: string | null
          bio?: string | null
          biopoints_balance?: number
          coins_balance?: number
          community_xp?: number
          confirmed_use_cases?: string[] | null
          contribution_index?: number
          created_at?: string
          credits_balance?: number
          ctg_balance?: number
          current_path?: string | null
          current_plan_code?: string | null
          default_give_back_guild_id?: string | null
          default_give_back_target_type?: string
          demurrage_exempt?: boolean
          dismissed_hints?: string[]
          email?: string
          featured_order?: number | null
          feedpoint_default_guilds?: boolean
          feedpoint_default_partner_entities?: boolean
          feedpoint_default_posts?: boolean
          feedpoint_default_quests?: boolean
          feedpoint_default_services?: boolean
          filter_by_houses?: boolean
          governance_weight?: number
          has_completed_onboarding?: boolean
          headline?: string | null
          id?: string
          instagram_url?: string | null
          is_agent?: boolean
          is_cooperative_member?: boolean
          last_ctg_demurrage_at?: string | null
          last_demurrage_at?: string | null
          last_milestone_popup_at?: string | null
          last_xp_recalculated_at?: string | null
          lifetime_credits_earned?: number
          lifetime_credits_faded?: number
          lifetime_credits_spent?: number
          linkedin_url?: string | null
          location?: string | null
          maker_xp?: number
          milestone_popups_enabled?: boolean
          name?: string
          onboarding_intent?: string | null
          onboarding_skipped?: boolean
          path_step?: number | null
          persona_confidence?: number | null
          persona_source?: string | null
          persona_type?: string
          preferred_language?: string | null
          public_visibility?: string
          pulse_nudge_sent?: boolean
          resource_catalyst_xp?: number
          role?: string
          stewardship_xp?: number
          stripe_account_id?: string | null
          stripe_connect_account_id?: string | null
          stripe_connect_onboarded?: boolean
          stripe_onboarding_complete?: boolean
          tech_commons_xp?: number
          total_shares_a?: number
          total_shares_b?: number
          trust_xp_granted_this_month?: number
          trust_xp_month_key?: string
          twitter_url?: string | null
          updated_at?: string
          use_cases_confirmed_at?: string | null
          user_id: string
          web_scopes?: string[]
          web_tags?: string[]
          website_url?: string | null
          xp?: number
          xp_level?: number
          xp_pending?: number
          xp_recent_12m?: number
          xp_total?: number
        }
        Update: {
          agent_interactions_reset_at?: string | null
          agent_interactions_this_month?: number | null
          allow_wall_comments?: boolean
          avatar_url?: string | null
          bio?: string | null
          biopoints_balance?: number
          coins_balance?: number
          community_xp?: number
          confirmed_use_cases?: string[] | null
          contribution_index?: number
          created_at?: string
          credits_balance?: number
          ctg_balance?: number
          current_path?: string | null
          current_plan_code?: string | null
          default_give_back_guild_id?: string | null
          default_give_back_target_type?: string
          demurrage_exempt?: boolean
          dismissed_hints?: string[]
          email?: string
          featured_order?: number | null
          feedpoint_default_guilds?: boolean
          feedpoint_default_partner_entities?: boolean
          feedpoint_default_posts?: boolean
          feedpoint_default_quests?: boolean
          feedpoint_default_services?: boolean
          filter_by_houses?: boolean
          governance_weight?: number
          has_completed_onboarding?: boolean
          headline?: string | null
          id?: string
          instagram_url?: string | null
          is_agent?: boolean
          is_cooperative_member?: boolean
          last_ctg_demurrage_at?: string | null
          last_demurrage_at?: string | null
          last_milestone_popup_at?: string | null
          last_xp_recalculated_at?: string | null
          lifetime_credits_earned?: number
          lifetime_credits_faded?: number
          lifetime_credits_spent?: number
          linkedin_url?: string | null
          location?: string | null
          maker_xp?: number
          milestone_popups_enabled?: boolean
          name?: string
          onboarding_intent?: string | null
          onboarding_skipped?: boolean
          path_step?: number | null
          persona_confidence?: number | null
          persona_source?: string | null
          persona_type?: string
          preferred_language?: string | null
          public_visibility?: string
          pulse_nudge_sent?: boolean
          resource_catalyst_xp?: number
          role?: string
          stewardship_xp?: number
          stripe_account_id?: string | null
          stripe_connect_account_id?: string | null
          stripe_connect_onboarded?: boolean
          stripe_onboarding_complete?: boolean
          tech_commons_xp?: number
          total_shares_a?: number
          total_shares_b?: number
          trust_xp_granted_this_month?: number
          trust_xp_month_key?: string
          twitter_url?: string | null
          updated_at?: string
          use_cases_confirmed_at?: string | null
          user_id?: string
          web_scopes?: string[]
          web_tags?: string[]
          website_url?: string | null
          xp?: number
          xp_level?: number
          xp_pending?: number
          xp_recent_12m?: number
          xp_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "profiles_default_give_back_guild_id_fkey"
            columns: ["default_give_back_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_access_grants: {
        Row: {
          created_at: string
          expires_at: string | null
          granted_by: string | null
          id: string
          note: string | null
          quest_id: string
          revoked_at: string | null
          revoked_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string | null
          granted_by?: string | null
          id?: string
          note?: string | null
          quest_id: string
          revoked_at?: string | null
          revoked_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          granted_by?: string | null
          id?: string
          note?: string | null
          quest_id?: string
          revoked_at?: string | null
          revoked_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_access_grants_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_access_requests: {
        Row: {
          cadre_version: number | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          id: string
          intention: string | null
          message: string | null
          quest_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cadre_version?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          intention?: string | null
          message?: string | null
          quest_id: string
          status?: string
          user_id: string
        }
        Update: {
          cadre_version?: number | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          intention?: string | null
          message?: string | null
          quest_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_access_requests_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_affiliations: {
        Row: {
          created_at: string
          created_by_user_id: string
          entity_id: string
          entity_type: string
          id: string
          quest_id: string
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id: string
          entity_id: string
          entity_type: string
          id?: string
          quest_id: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          created_by_user_id?: string
          entity_id?: string
          entity_type?: string
          id?: string
          quest_id?: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_affiliations_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_cadres: {
        Row: {
          id: string
          intention: string
          modalites: NonNullable<Json>
          pressenties: string[]
          published_at: string
          published_by: string | null
          quest_id: string
          source: string
          version: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          intention?: string
          modalites?: NonNullable<Json>
          pressenties?: string[]
          published_at?: string
          published_by?: string | null
          quest_id: string
          source?: string
          version: number
        }
        Update: {
          id?: string
          intention?: string
          modalites?: NonNullable<Json>
          pressenties?: string[]
          published_at?: string
          published_by?: string | null
          quest_id?: string
          source?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "quest_cadres_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_campaigns: {
        Row: {
          campaign_currency: string
          created_at: string
          created_by_user_id: string
          currency: string
          dispatch_mode: string
          dispatched_at: string | null
          dispatched_by: string | null
          goal_amount: number
          id: string
          quest_id: string
          raised_amount: number
          status: string
          threshold_amount: number | null
          threshold_reached_at: string | null
          title: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          campaign_currency?: string
          created_at?: string
          created_by_user_id: string
          currency?: string
          dispatch_mode?: string
          dispatched_at?: string | null
          dispatched_by?: string | null
          goal_amount?: number
          id?: string
          quest_id: string
          raised_amount?: number
          status?: string
          threshold_amount?: number | null
          threshold_reached_at?: string | null
          title?: string
          type?: string
          updated_at?: string
        }
        Update: {
          campaign_currency?: string
          created_at?: string
          created_by_user_id?: string
          currency?: string
          dispatch_mode?: string
          dispatched_at?: string | null
          dispatched_by?: string | null
          goal_amount?: number
          id?: string
          quest_id?: string
          raised_amount?: number
          status?: string
          threshold_amount?: number | null
          threshold_reached_at?: string | null
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_campaigns_dispatched_by_fkey"
            columns: ["dispatched_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "quest_campaigns_dispatched_by_fkey"
            columns: ["dispatched_by"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "quest_campaigns_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_compensation_requests: {
        Row: {
          caller_id: string
          created_at: string
          quest_id: string
          request_id: string
          result: Json | null
        }
        ComputedFields: never
        Insert: {
          caller_id: string
          created_at?: string
          quest_id: string
          request_id: string
          result?: Json | null
        }
        Update: {
          caller_id?: string
          created_at?: string
          quest_id?: string
          request_id?: string
          result?: Json | null
        }
        Relationships: []
      }
      quest_contracts: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          created_by: string | null
          id: string
          quest_id: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          quest_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          quest_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_contracts_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_distributions: {
        Row: {
          currency: string
          distributed_at: string
          distributed_by: string | null
          distribution_mode: string
          flagged: boolean
          id: string
          quest_id: string
          recipient_snapshot: NonNullable<Json>
          request_id: string | null
          total_amount: number
        }
        ComputedFields: never
        Insert: {
          currency: string
          distributed_at?: string
          distributed_by?: string | null
          distribution_mode: string
          flagged?: boolean
          id?: string
          quest_id: string
          recipient_snapshot: NonNullable<Json>
          request_id?: string | null
          total_amount: number
        }
        Update: {
          currency?: string
          distributed_at?: string
          distributed_by?: string | null
          distribution_mode?: string
          flagged?: boolean
          id?: string
          quest_id?: string
          recipient_snapshot?: NonNullable<Json>
          request_id?: string | null
          total_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "quest_distributions_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_email_invites: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          id: string
          invited_by_user_id: string
          quest_id: string
          status: string
          token: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by_user_id: string
          quest_id: string
          status?: string
          token?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by_user_id?: string
          quest_id?: string
          status?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_email_invites_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_escrow_remainders: {
        Row: {
          closed_at: string
          created_at: string
          deadline: string
          decided_at: string | null
          decided_by: string | null
          notified_reminder_at: string | null
          notified_start_at: string | null
          quest_id: string
          request_id: string | null
          result: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          closed_at: string
          created_at?: string
          deadline: string
          decided_at?: string | null
          decided_by?: string | null
          notified_reminder_at?: string | null
          notified_start_at?: string | null
          quest_id: string
          request_id?: string | null
          result?: Json | null
          status?: string
        }
        Update: {
          closed_at?: string
          created_at?: string
          deadline?: string
          decided_at?: string | null
          decided_by?: string | null
          notified_reminder_at?: string | null
          notified_start_at?: string | null
          quest_id?: string
          request_id?: string | null
          result?: Json | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_escrow_remainders_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: true
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_escrow_restorations: {
        Row: {
          coins_debited: number
          coins_lost: number
          coins_paid: number
          coins_restored: number
          distributions: number
          escrow_after: number
          escrow_before: number
          quest_id: string
          restored_at: string
        }
        ComputedFields: never
        Insert: {
          coins_debited: number
          coins_lost: number
          coins_paid: number
          coins_restored: number
          distributions: number
          escrow_after: number
          escrow_before: number
          quest_id: string
          restored_at?: string
        }
        Update: {
          coins_debited?: number
          coins_lost?: number
          coins_paid?: number
          coins_restored?: number
          distributions?: number
          escrow_after?: number
          escrow_before?: number
          quest_id?: string
          restored_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_escrow_restorations_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: true
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_external_links: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          external_id: string
          quest_id: string
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          external_id: string
          quest_id: string
          source: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          external_id?: string
          quest_id?: string
          source?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_external_links_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_external_spendings: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          description: string
          id: string
          quest_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          description: string
          id?: string
          quest_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          quest_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_external_spendings_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_funding: {
        Row: {
          amount: number
          campaign_id: string | null
          created_at: string
          currency: string | null
          debit_transaction_id: string | null
          funder_user_id: string | null
          id: string
          quest_id: string
          refund_transaction_id: string | null
          refunded_amount: number | null
          refunded_at: string | null
          request_id: string | null
          status: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          campaign_id?: string | null
          created_at?: string
          currency?: string | null
          debit_transaction_id?: string | null
          funder_user_id?: string | null
          id?: string
          quest_id: string
          refund_transaction_id?: string | null
          refunded_amount?: number | null
          refunded_at?: string | null
          request_id?: string | null
          status?: string
          type?: string
          updated_at?: string
        }
        Update: {
          amount?: number
          campaign_id?: string | null
          created_at?: string
          currency?: string | null
          debit_transaction_id?: string | null
          funder_user_id?: string | null
          id?: string
          quest_id?: string
          refund_transaction_id?: string | null
          refunded_amount?: number | null
          refunded_at?: string | null
          request_id?: string | null
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_funding_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "quest_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_funding_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_funding_contributions: {
        Row: {
          amount: number
          campaign_id: string | null
          created_at: string
          currency: string
          funder_user_id: string
          id: string
          note: string | null
          quest_id: string
          refunded_at: string | null
          request_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          campaign_id?: string | null
          created_at?: string
          currency: string
          funder_user_id: string
          id?: string
          note?: string | null
          quest_id: string
          refunded_at?: string | null
          request_id?: string | null
        }
        Update: {
          amount?: number
          campaign_id?: string | null
          created_at?: string
          currency?: string
          funder_user_id?: string
          id?: string
          note?: string | null
          quest_id?: string
          refunded_at?: string | null
          request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quest_funding_contributions_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "quest_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_funding_contributions_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_hosts: {
        Row: {
          created_at: string
          created_by_user_id: string
          entity_id: string
          entity_type: string
          id: string
          quest_id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id: string
          entity_id: string
          entity_type: string
          id?: string
          quest_id: string
          role?: string
        }
        Update: {
          created_at?: string
          created_by_user_id?: string
          entity_id?: string
          entity_type?: string
          id?: string
          quest_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_hosts_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_need_calls: {
        Row: {
          call_url: string
          created_at: string
          proposal_id: string
          scheduled_at: string
          scheduled_by: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          call_url: string
          created_at?: string
          proposal_id: string
          scheduled_at: string
          scheduled_by: string
          updated_at?: string
        }
        Update: {
          call_url?: string
          created_at?: string
          proposal_id?: string
          scheduled_at?: string
          scheduled_by?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_need_calls_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: true
            referencedRelation: "quest_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_need_external_links: {
        Row: {
          created_at: string
          external_id: string
          need_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_id: string
          need_id: string
          source: string
        }
        Update: {
          created_at?: string
          external_id?: string
          need_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_need_external_links_need_id_fkey"
            columns: ["need_id"]
            isOneToOne: true
            referencedRelation: "quest_needs"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_need_handlers: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          handler_id: string
          handler_type: string
          id: string
          need_id: string
          quest_id: string
          requested_by: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          handler_id: string
          handler_type: string
          id?: string
          need_id: string
          quest_id: string
          requested_by?: string | null
          status: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          handler_id?: string
          handler_type?: string
          id?: string
          need_id?: string
          quest_id?: string
          requested_by?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_need_handlers_need_id_fkey"
            columns: ["need_id"]
            isOneToOne: false
            referencedRelation: "quest_needs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_need_handlers_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_needs: {
        Row: {
          category: string | null
          created_at: string
          created_by_user_id: string
          description: string | null
          description_i18n: NonNullable<Json>
          id: string
          is_public: boolean
          met_at: string | null
          met_by: string | null
          met_proposal_id: string | null
          quest_id: string
          requires_discovery_call: boolean
          response_channel: string
          response_room_id: string | null
          status: string | null
          title: string
          title_i18n: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          created_by_user_id: string
          description?: string | null
          description_i18n?: NonNullable<Json>
          id?: string
          is_public?: boolean
          met_at?: string | null
          met_by?: string | null
          met_proposal_id?: string | null
          quest_id: string
          requires_discovery_call?: boolean
          response_channel?: string
          response_room_id?: string | null
          status?: string | null
          title: string
          title_i18n?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          created_by_user_id?: string
          description?: string | null
          description_i18n?: NonNullable<Json>
          id?: string
          is_public?: boolean
          met_at?: string | null
          met_by?: string | null
          met_proposal_id?: string | null
          quest_id?: string
          requires_discovery_call?: boolean
          response_channel?: string
          response_room_id?: string | null
          status?: string | null
          title?: string
          title_i18n?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_needs_met_proposal_id_fkey"
            columns: ["met_proposal_id"]
            isOneToOne: false
            referencedRelation: "quest_proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_needs_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_needs_response_room_id_fkey"
            columns: ["response_room_id"]
            isOneToOne: false
            referencedRelation: "discussion_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_participants: {
        Row: {
          access_level: string | null
          cadre_accepted_at: string | null
          cadre_version: number | null
          can_edit: boolean
          created_at: string
          edit_waiver_version: number | null
          ends_at: string | null
          id: string
          intention: string | null
          quest_id: string
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_level?: string | null
          cadre_accepted_at?: string | null
          cadre_version?: number | null
          can_edit?: boolean
          created_at?: string
          edit_waiver_version?: number | null
          ends_at?: string | null
          id?: string
          intention?: string | null
          quest_id: string
          role?: string
          status?: string
          user_id: string
        }
        Update: {
          access_level?: string | null
          cadre_accepted_at?: string | null
          cadre_version?: number | null
          can_edit?: boolean
          created_at?: string
          edit_waiver_version?: number | null
          ends_at?: string | null
          id?: string
          intention?: string | null
          quest_id?: string
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_participants_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_proposal_responders: {
        Row: {
          created_at: string
          id: string
          invited_by: string | null
          proposal_id: string
          quest_id: string
          responded_at: string | null
          role: string
          share_pct: number | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invited_by?: string | null
          proposal_id: string
          quest_id: string
          responded_at?: string | null
          role?: string
          share_pct?: number | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_by?: string | null
          proposal_id?: string
          quest_id?: string
          responded_at?: string | null
          role?: string
          share_pct?: number | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_proposal_responders_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "quest_proposals"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_proposal_responders_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_proposal_upvotes: {
        Row: {
          created_at: string
          id: string
          proposal_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          proposal_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          proposal_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_proposal_upvotes_proposal_id_fkey"
            columns: ["proposal_id"]
            isOneToOne: false
            referencedRelation: "quest_proposals"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_proposals: {
        Row: {
          created_at: string
          delivered_at: string | null
          delivered_by: string | null
          description: string | null
          id: string
          need_id: string | null
          proposer_id: string
          proposer_type: string
          quest_id: string
          recognized_at: string | null
          recognized_by: string | null
          requested_credits: number
          requested_currency: string | null
          requested_fiat: number | null
          status: string
          title: string
          updated_at: string
          upvotes_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivered_at?: string | null
          delivered_by?: string | null
          description?: string | null
          id?: string
          need_id?: string | null
          proposer_id: string
          proposer_type?: string
          quest_id: string
          recognized_at?: string | null
          recognized_by?: string | null
          requested_credits?: number
          requested_currency?: string | null
          requested_fiat?: number | null
          status?: string
          title: string
          updated_at?: string
          upvotes_count?: number
        }
        Update: {
          created_at?: string
          delivered_at?: string | null
          delivered_by?: string | null
          description?: string | null
          id?: string
          need_id?: string | null
          proposer_id?: string
          proposer_type?: string
          quest_id?: string
          recognized_at?: string | null
          recognized_by?: string | null
          requested_credits?: number
          requested_currency?: string | null
          requested_fiat?: number | null
          status?: string
          title?: string
          updated_at?: string
          upvotes_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "quest_proposals_need_id_fkey"
            columns: ["need_id"]
            isOneToOne: false
            referencedRelation: "quest_needs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_proposals_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_register_optouts: {
        Row: {
          created_at: string
          quest_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          quest_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          quest_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_register_optouts_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_reprises: {
        Row: {
          created_at: string
          created_by: string | null
          quest_id: string
          source_quest_id: string | null
          what_changes: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          quest_id: string
          source_quest_id?: string | null
          what_changes: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          quest_id?: string
          source_quest_id?: string | null
          what_changes?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_reprises_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: true
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_reprises_source_quest_id_fkey"
            columns: ["source_quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_resources: {
        Row: {
          capability_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          kind: string
          offered_by: string | null
          quest_id: string
          source: string
          title: string
        }
        ComputedFields: never
        Insert: {
          capability_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind: string
          offered_by?: string | null
          quest_id: string
          source?: string
          title: string
        }
        Update: {
          capability_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          kind?: string
          offered_by?: string | null
          quest_id?: string
          source?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_resources_capability_id_fkey"
            columns: ["capability_id"]
            isOneToOne: false
            referencedRelation: "capabilities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_resources_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_returns: {
        Row: {
          author_id: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          description: string | null
          failed: string | null
          id: string
          kind: string
          reprise_quest_id: string
          source_quest_id: string
          status: string
          subtask_id: string | null
          title: string | null
          worked: string | null
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          description?: string | null
          failed?: string | null
          id?: string
          kind: string
          reprise_quest_id: string
          source_quest_id: string
          status?: string
          subtask_id?: string | null
          title?: string | null
          worked?: string | null
        }
        Update: {
          author_id?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          description?: string | null
          failed?: string | null
          id?: string
          kind?: string
          reprise_quest_id?: string
          source_quest_id?: string
          status?: string
          subtask_id?: string | null
          title?: string | null
          worked?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quest_returns_reprise_quest_id_fkey"
            columns: ["reprise_quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_returns_source_quest_id_fkey"
            columns: ["source_quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_returns_subtask_id_fkey"
            columns: ["subtask_id"]
            isOneToOne: false
            referencedRelation: "quest_subtasks"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_subtask_need_links: {
        Row: {
          created_at: string
          need_id: string
          proposal_id: string
          quest_id: string
          subtask_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          need_id: string
          proposal_id: string
          quest_id: string
          subtask_id: string
        }
        Update: {
          created_at?: string
          need_id?: string
          proposal_id?: string
          quest_id?: string
          subtask_id?: string
        }
        Relationships: []
      }
      quest_subtasks: {
        Row: {
          assignee_user_id: string | null
          assignee_user_ids: string[]
          completed_at: string | null
          completed_by_user_id: string | null
          contribution_weight: number
          created_at: string
          credit_reward: number | null
          ctg_reward: number
          description: string | null
          due_date: string | null
          estimated_minutes: number | null
          evidence_url: string | null
          external_ref: string | null
          external_source: string | null
          external_synced_at: string | null
          id: string
          order_index: number
          priority: string
          quest_id: string
          status: string
          title: string
          updated_at: string
          visibility: string | null
          xp_reward: number | null
        }
        ComputedFields: never
        Insert: {
          assignee_user_id?: string | null
          assignee_user_ids?: string[]
          completed_at?: string | null
          completed_by_user_id?: string | null
          contribution_weight?: number
          created_at?: string
          credit_reward?: number | null
          ctg_reward?: number
          description?: string | null
          due_date?: string | null
          estimated_minutes?: number | null
          evidence_url?: string | null
          external_ref?: string | null
          external_source?: string | null
          external_synced_at?: string | null
          id?: string
          order_index?: number
          priority?: string
          quest_id: string
          status?: string
          title: string
          updated_at?: string
          visibility?: string | null
          xp_reward?: number | null
        }
        Update: {
          assignee_user_id?: string | null
          assignee_user_ids?: string[]
          completed_at?: string | null
          completed_by_user_id?: string | null
          contribution_weight?: number
          created_at?: string
          credit_reward?: number | null
          ctg_reward?: number
          description?: string | null
          due_date?: string | null
          estimated_minutes?: number | null
          evidence_url?: string | null
          external_ref?: string | null
          external_source?: string | null
          external_synced_at?: string | null
          id?: string
          order_index?: number
          priority?: string
          quest_id?: string
          status?: string
          title?: string
          updated_at?: string
          visibility?: string | null
          xp_reward?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "quest_subtasks_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_territories: {
        Row: {
          id: string
          is_hidden: boolean
          is_primary: boolean
          quest_id: string
          relation_type: string
          territory_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_hidden?: boolean
          is_primary?: boolean
          quest_id: string
          relation_type?: string
          territory_id: string
        }
        Update: {
          id?: string
          is_hidden?: boolean
          is_primary?: boolean
          quest_id?: string
          relation_type?: string
          territory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_territories_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_territories_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_topics: {
        Row: {
          id: string
          quest_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          quest_id: string
          topic_id: string
        }
        Update: {
          id?: string
          quest_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_topics_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quest_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_update_external_links: {
        Row: {
          created_at: string
          external_id: string
          source: string
          update_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          external_id: string
          source: string
          update_id: string
        }
        Update: {
          created_at?: string
          external_id?: string
          source?: string
          update_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_update_external_links_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: true
            referencedRelation: "quest_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_update_upvotes: {
        Row: {
          created_at: string
          id: string
          update_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          update_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          update_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_update_upvotes_update_id_fkey"
            columns: ["update_id"]
            isOneToOne: false
            referencedRelation: "quest_updates"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_updates: {
        Row: {
          author_id: string
          comments_enabled: boolean
          content: string | null
          created_at: string
          deleted_at: string | null
          id: string
          image_url: string | null
          is_deleted: boolean
          is_draft: boolean
          pinned: boolean
          posted_as_entity_id: string | null
          posted_as_entity_type: string | null
          posted_as_label: string | null
          quest_id: string
          title: string
          type: string
          updated_at: string
          upvote_count: number
          visibility: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          comments_enabled?: boolean
          content?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          is_draft?: boolean
          pinned?: boolean
          posted_as_entity_id?: string | null
          posted_as_entity_type?: string | null
          posted_as_label?: string | null
          quest_id: string
          title: string
          type?: string
          updated_at?: string
          upvote_count?: number
          visibility?: string
        }
        Update: {
          author_id?: string
          comments_enabled?: boolean
          content?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          image_url?: string | null
          is_deleted?: boolean
          is_draft?: boolean
          pinned?: boolean
          posted_as_entity_id?: string | null
          posted_as_entity_type?: string | null
          posted_as_label?: string | null
          quest_id?: string
          title?: string
          type?: string
          updated_at?: string
          upvote_count?: number
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_updates_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quest_value_pie_log: {
        Row: {
          coins_awarded: number
          contributor_id: string
          created_at: string
          id: string
          quest_id: string
          share_percent: number
          weighted_units: number
        }
        ComputedFields: never
        Insert: {
          coins_awarded?: number
          contributor_id: string
          created_at?: string
          id?: string
          quest_id: string
          share_percent?: number
          weighted_units?: number
        }
        Update: {
          coins_awarded?: number
          contributor_id?: string
          created_at?: string
          id?: string
          quest_id?: string
          share_percent?: number
          weighted_units?: number
        }
        Relationships: []
      }
      quest_visits: {
        Row: {
          quest_id: string
          user_id: string
          visited_at: string
        }
        ComputedFields: never
        Insert: {
          quest_id: string
          user_id: string
          visited_at?: string
        }
        Update: {
          quest_id?: string
          user_id?: string
          visited_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "quest_visits_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      quests: {
        Row: {
          access_min_level: string
          access_mode: string
          access_plans: string[]
          access_role_ids: string[]
          ai_summary: string | null
          allow_fundraising: boolean
          boost_expires_at: string | null
          class_id: string | null
          closed_at: string | null
          coin_budget: number
          coin_escrow: number
          coin_escrow_status: string
          coins_budget: number
          coins_escrow: number
          coins_escrow_status: string
          company_id: string | null
          cover_focal_y: number
          cover_image_url: string | null
          created_at: string
          created_by_user_id: string
          credit_budget: number
          credit_budget_debited: number
          credit_budget_settled: number
          credit_reward: number
          ctg_budget: number
          ctg_escrow: number
          ctg_escrow_frozen_at: string | null
          ctg_escrow_status: string
          deleted_at: string | null
          description: string | null
          eco_category: Database["public"]["Enums"]["eco_category"] | null
          entry_mode: string | null
          envelope_currency: string
          envelope_total: number | null
          escrow_credits: number
          external_spending: number
          featured_order: number | null
          features_config: NonNullable<Json>
          funding_goal_credits: number | null
          funding_type: string
          fundraising_cancelled: boolean
          guild_id: string | null
          id: string
          is_boosted: boolean
          is_deleted: boolean
          is_draft: boolean
          is_featured: boolean
          mission_budget_max: number | null
          mission_budget_min: number | null
          monetization_type: Database["public"]["Enums"]["monetization_type"]
          natural_system_id: string | null
          ocu_enabled: boolean
          otg_edges_created: boolean
          owner_id: string | null
          owner_type: string
          payment_type: string
          payout_user_id: string | null
          pie_frozen_at: string | null
          pie_frozen_by: string | null
          pie_snapshot: Json | null
          pinned_at: string | null
          price_currency: string
          price_fiat: number
          priority: string
          public_visibility: string
          quest_nature: string | null
          reprise_open: boolean
          reward_currency: string
          reward_xp: number
          status: Database["public"]["Enums"]["quest_status"]
          title: string
          universe_visibility: string
          updated_at: string
          value_pie_calculated: boolean | null
          web_scopes: string[] | null
          web_tags: string[] | null
          web_visibility_override: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          access_min_level?: string
          access_mode?: string
          access_plans?: string[]
          access_role_ids?: string[]
          ai_summary?: string | null
          allow_fundraising?: boolean
          boost_expires_at?: string | null
          class_id?: string | null
          closed_at?: string | null
          coin_budget?: number
          coin_escrow?: number
          coin_escrow_status?: string
          coins_budget?: number
          coins_escrow?: number
          coins_escrow_status?: string
          company_id?: string | null
          cover_focal_y?: number
          cover_image_url?: string | null
          created_at?: string
          created_by_user_id: string
          credit_budget?: number
          credit_budget_debited?: number
          credit_budget_settled?: number
          credit_reward?: number
          ctg_budget?: number
          ctg_escrow?: number
          ctg_escrow_frozen_at?: string | null
          ctg_escrow_status?: string
          deleted_at?: string | null
          description?: string | null
          eco_category?: Database["public"]["Enums"]["eco_category"] | null
          entry_mode?: string | null
          envelope_currency?: string
          envelope_total?: number | null
          escrow_credits?: number
          external_spending?: number
          featured_order?: number | null
          features_config?: NonNullable<Json>
          funding_goal_credits?: number | null
          funding_type?: string
          fundraising_cancelled?: boolean
          guild_id?: string | null
          id?: string
          is_boosted?: boolean
          is_deleted?: boolean
          is_draft?: boolean
          is_featured?: boolean
          mission_budget_max?: number | null
          mission_budget_min?: number | null
          monetization_type?: Database["public"]["Enums"]["monetization_type"]
          natural_system_id?: string | null
          ocu_enabled?: boolean
          otg_edges_created?: boolean
          owner_id?: string | null
          owner_type?: string
          payment_type?: string
          payout_user_id?: string | null
          pie_frozen_at?: string | null
          pie_frozen_by?: string | null
          pie_snapshot?: Json | null
          pinned_at?: string | null
          price_currency?: string
          price_fiat?: number
          priority?: string
          public_visibility?: string
          quest_nature?: string | null
          reprise_open?: boolean
          reward_currency?: string
          reward_xp?: number
          status?: Database["public"]["Enums"]["quest_status"]
          title: string
          universe_visibility?: string
          updated_at?: string
          value_pie_calculated?: boolean | null
          web_scopes?: string[] | null
          web_tags?: string[] | null
          web_visibility_override?: string
          website_url?: string | null
        }
        Update: {
          access_min_level?: string
          access_mode?: string
          access_plans?: string[]
          access_role_ids?: string[]
          ai_summary?: string | null
          allow_fundraising?: boolean
          boost_expires_at?: string | null
          class_id?: string | null
          closed_at?: string | null
          coin_budget?: number
          coin_escrow?: number
          coin_escrow_status?: string
          coins_budget?: number
          coins_escrow?: number
          coins_escrow_status?: string
          company_id?: string | null
          cover_focal_y?: number
          cover_image_url?: string | null
          created_at?: string
          created_by_user_id?: string
          credit_budget?: number
          credit_budget_debited?: number
          credit_budget_settled?: number
          credit_reward?: number
          ctg_budget?: number
          ctg_escrow?: number
          ctg_escrow_frozen_at?: string | null
          ctg_escrow_status?: string
          deleted_at?: string | null
          description?: string | null
          eco_category?: Database["public"]["Enums"]["eco_category"] | null
          entry_mode?: string | null
          envelope_currency?: string
          envelope_total?: number | null
          escrow_credits?: number
          external_spending?: number
          featured_order?: number | null
          features_config?: NonNullable<Json>
          funding_goal_credits?: number | null
          funding_type?: string
          fundraising_cancelled?: boolean
          guild_id?: string | null
          id?: string
          is_boosted?: boolean
          is_deleted?: boolean
          is_draft?: boolean
          is_featured?: boolean
          mission_budget_max?: number | null
          mission_budget_min?: number | null
          monetization_type?: Database["public"]["Enums"]["monetization_type"]
          natural_system_id?: string | null
          ocu_enabled?: boolean
          otg_edges_created?: boolean
          owner_id?: string | null
          owner_type?: string
          payment_type?: string
          payout_user_id?: string | null
          pie_frozen_at?: string | null
          pie_frozen_by?: string | null
          pie_snapshot?: Json | null
          pinned_at?: string | null
          price_currency?: string
          price_fiat?: number
          priority?: string
          public_visibility?: string
          quest_nature?: string | null
          reprise_open?: boolean
          reward_currency?: string
          reward_xp?: number
          status?: Database["public"]["Enums"]["quest_status"]
          title?: string
          universe_visibility?: string
          updated_at?: string
          value_pie_calculated?: boolean | null
          web_scopes?: string[] | null
          web_tags?: string[] | null
          web_visibility_override?: string
          website_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quests_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "guild_quest_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quests_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quests_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quests_natural_system_id_fkey"
            columns: ["natural_system_id"]
            isOneToOne: false
            referencedRelation: "natural_systems"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limit_entries: {
        Row: {
          action_type: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_type: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          action_type?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      referrals: {
        Row: {
          bonus_xp: number
          code: string
          created_at: string
          id: string
          is_used: boolean
          owner_user_id: string
          used_by_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          bonus_xp?: number
          code: string
          created_at?: string
          id?: string
          is_used?: boolean
          owner_user_id: string
          used_by_user_id?: string | null
        }
        Update: {
          bonus_xp?: number
          code?: string
          created_at?: string
          id?: string
          is_used?: boolean
          owner_user_id?: string
          used_by_user_id?: string | null
        }
        Relationships: []
      }
      reports: {
        Row: {
          created_at: string
          id: string
          reason: string | null
          reporter_id: string
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          status: string
          target_id: string
          target_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason?: string | null
          reporter_id: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
          target_id: string
          target_type: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string | null
          reporter_id?: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
          target_id?: string
          target_type?: string
        }
        Relationships: []
      }
      revenue_share_records: {
        Row: {
          agent_id: string | null
          amount: number
          beneficiary_id: string | null
          beneficiary_type: Database["public"]["Enums"]["billing_entity_type"]
          created_at: string
          currency: string | null
          id: string
          share_pct: number | null
          usage_record_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          amount?: number
          beneficiary_id?: string | null
          beneficiary_type: Database["public"]["Enums"]["billing_entity_type"]
          created_at?: string
          currency?: string | null
          id?: string
          share_pct?: number | null
          usage_record_id?: string | null
        }
        Update: {
          agent_id?: string | null
          amount?: number
          beneficiary_id?: string | null
          beneficiary_type?: Database["public"]["Enums"]["billing_entity_type"]
          created_at?: string
          currency?: string | null
          id?: string
          share_pct?: number | null
          usage_record_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "revenue_share_records_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "revenue_share_records_usage_record_id_fkey"
            columns: ["usage_record_id"]
            isOneToOne: false
            referencedRelation: "agent_usage_records"
            referencedColumns: ["id"]
          },
        ]
      }
      ritual_attendees: {
        Row: {
          id: string
          joined_at: string
          occurrence_id: string
          role: string
          status: string
          user_id: string
          xp_granted: boolean
        }
        ComputedFields: never
        Insert: {
          id?: string
          joined_at?: string
          occurrence_id: string
          role?: string
          status?: string
          user_id: string
          xp_granted?: boolean
        }
        Update: {
          id?: string
          joined_at?: string
          occurrence_id?: string
          role?: string
          status?: string
          user_id?: string
          xp_granted?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "ritual_attendees_occurrence_id_fkey"
            columns: ["occurrence_id"]
            isOneToOne: false
            referencedRelation: "ritual_occurrences"
            referencedColumns: ["id"]
          },
        ]
      }
      ritual_occurrences: {
        Row: {
          created_at: string
          decisions: Json | null
          ended_at: string | null
          id: string
          notes: string | null
          quests_created: string[] | null
          ritual_id: string
          scheduled_at: string
          status: string
          updated_at: string
          visio_link: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decisions?: Json | null
          ended_at?: string | null
          id?: string
          notes?: string | null
          quests_created?: string[] | null
          ritual_id: string
          scheduled_at: string
          status?: string
          updated_at?: string
          visio_link?: string | null
        }
        Update: {
          created_at?: string
          decisions?: Json | null
          ended_at?: string | null
          id?: string
          notes?: string | null
          quests_created?: string[] | null
          ritual_id?: string
          scheduled_at?: string
          status?: string
          updated_at?: string
          visio_link?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ritual_occurrences_ritual_id_fkey"
            columns: ["ritual_id"]
            isOneToOne: false
            referencedRelation: "rituals"
            referencedColumns: ["id"]
          },
        ]
      }
      rituals: {
        Row: {
          access_roles: string[] | null
          access_type: Database["public"]["Enums"]["ritual_access_type"]
          archive_visibility: string
          created_at: string
          created_by_user_id: string
          credit_reward: number | null
          custom_cron: string | null
          default_visio_link: string | null
          description: string | null
          duration_minutes: number
          external_ref: string | null
          external_source: string | null
          facilitator_xp_bonus: number
          frequency: Database["public"]["Enums"]["ritual_frequency"]
          guild_id: string | null
          id: string
          is_active: boolean
          min_share_class: string | null
          min_xp: number | null
          next_occurrence: string | null
          program_segments: Json | null
          quest_id: string | null
          recording_enabled: boolean
          session_type: Database["public"]["Enums"]["ritual_session_type"]
          title: string
          updated_at: string
          xp_reward: number
        }
        ComputedFields: never
        Insert: {
          access_roles?: string[] | null
          access_type?: Database["public"]["Enums"]["ritual_access_type"]
          archive_visibility?: string
          created_at?: string
          created_by_user_id: string
          credit_reward?: number | null
          custom_cron?: string | null
          default_visio_link?: string | null
          description?: string | null
          duration_minutes?: number
          external_ref?: string | null
          external_source?: string | null
          facilitator_xp_bonus?: number
          frequency?: Database["public"]["Enums"]["ritual_frequency"]
          guild_id?: string | null
          id?: string
          is_active?: boolean
          min_share_class?: string | null
          min_xp?: number | null
          next_occurrence?: string | null
          program_segments?: Json | null
          quest_id?: string | null
          recording_enabled?: boolean
          session_type?: Database["public"]["Enums"]["ritual_session_type"]
          title: string
          updated_at?: string
          xp_reward?: number
        }
        Update: {
          access_roles?: string[] | null
          access_type?: Database["public"]["Enums"]["ritual_access_type"]
          archive_visibility?: string
          created_at?: string
          created_by_user_id?: string
          credit_reward?: number | null
          custom_cron?: string | null
          default_visio_link?: string | null
          description?: string | null
          duration_minutes?: number
          external_ref?: string | null
          external_source?: string | null
          facilitator_xp_bonus?: number
          frequency?: Database["public"]["Enums"]["ritual_frequency"]
          guild_id?: string | null
          id?: string
          is_active?: boolean
          min_share_class?: string | null
          min_xp?: number | null
          next_occurrence?: string | null
          program_segments?: Json | null
          quest_id?: string | null
          recording_enabled?: boolean
          session_type?: Database["public"]["Enums"]["ritual_session_type"]
          title?: string
          updated_at?: string
          xp_reward?: number
        }
        Relationships: [
          {
            foreignKeyName: "rituals_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rituals_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      search_index: {
        Row: {
          audience: string
          body: string
          content_hash: string
          embedding: string | null
          entity_id: string
          entity_type: string
          id: string
          indexed_at: string
          source_updated_at: string | null
          territories: string[]
          title: string
          topics: string[]
          url: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          body?: string
          content_hash: string
          embedding?: string | null
          entity_id: string
          entity_type: string
          id?: string
          indexed_at?: string
          source_updated_at?: string | null
          territories?: string[]
          title: string
          topics?: string[]
          url: string
        }
        Update: {
          audience?: string
          body?: string
          content_hash?: string
          embedding?: string | null
          entity_id?: string
          entity_type?: string
          id?: string
          indexed_at?: string
          source_updated_at?: string | null
          territories?: string[]
          title?: string
          topics?: string[]
          url?: string
        }
        Relationships: []
      }
      service_territories: {
        Row: {
          id: string
          is_primary: boolean
          relation_type: string
          service_id: string
          territory_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_primary?: boolean
          relation_type?: string
          service_id: string
          territory_id: string
        }
        Update: {
          id?: string
          is_primary?: boolean
          relation_type?: string
          service_id?: string
          territory_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_territories_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_territories_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      service_topics: {
        Row: {
          id: string
          service_id: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          service_id: string
          topic_id: string
        }
        Update: {
          id?: string
          service_id?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_topics_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          boost_expires_at: string | null
          created_at: string
          deleted_at: string | null
          description: string | null
          duration_minutes: number | null
          featured_order: number | null
          format: string | null
          id: string
          image_url: string | null
          is_active: boolean
          is_boosted: boolean
          is_deleted: boolean
          is_draft: boolean
          location_text: string | null
          location_type: string
          online_location_type: string | null
          online_location_url_template: string | null
          owner_id: string | null
          owner_type: string
          price_amount: number | null
          price_currency: string
          provider_guild_id: string | null
          provider_user_id: string | null
          public_visibility: string
          service_type: string
          source_capability_id: string | null
          stripe_price_id: string | null
          title: string
          universe_visibility: string
          updated_at: string
          web_scopes: string[] | null
          web_tags: string[] | null
          web_visibility_override: string
        }
        ComputedFields: never
        Insert: {
          boost_expires_at?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          duration_minutes?: number | null
          featured_order?: number | null
          format?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_boosted?: boolean
          is_deleted?: boolean
          is_draft?: boolean
          location_text?: string | null
          location_type?: string
          online_location_type?: string | null
          online_location_url_template?: string | null
          owner_id?: string | null
          owner_type?: string
          price_amount?: number | null
          price_currency?: string
          provider_guild_id?: string | null
          provider_user_id?: string | null
          public_visibility?: string
          service_type?: string
          source_capability_id?: string | null
          stripe_price_id?: string | null
          title: string
          universe_visibility?: string
          updated_at?: string
          web_scopes?: string[] | null
          web_tags?: string[] | null
          web_visibility_override?: string
        }
        Update: {
          boost_expires_at?: string | null
          created_at?: string
          deleted_at?: string | null
          description?: string | null
          duration_minutes?: number | null
          featured_order?: number | null
          format?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          is_boosted?: boolean
          is_deleted?: boolean
          is_draft?: boolean
          location_text?: string | null
          location_type?: string
          online_location_type?: string | null
          online_location_url_template?: string | null
          owner_id?: string | null
          owner_type?: string
          price_amount?: number | null
          price_currency?: string
          provider_guild_id?: string | null
          provider_user_id?: string | null
          public_visibility?: string
          service_type?: string
          source_capability_id?: string | null
          stripe_price_id?: string | null
          title?: string
          universe_visibility?: string
          updated_at?: string
          web_scopes?: string[] | null
          web_tags?: string[] | null
          web_visibility_override?: string
        }
        Relationships: [
          {
            foreignKeyName: "services_provider_guild_id_fkey"
            columns: ["provider_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "services_source_capability_id_fkey"
            columns: ["source_capability_id"]
            isOneToOne: false
            referencedRelation: "capabilities"
            referencedColumns: ["id"]
          },
        ]
      }
      shareholdings: {
        Row: {
          admitted_at: string | null
          company_id: string | null
          created_at: string
          id: string
          number_of_shares: number
          purchase_price_per_share: number
          refunded_at: string | null
          share_class: string
          stripe_payment_intent_id: string | null
          total_paid: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admitted_at?: string | null
          company_id?: string | null
          created_at?: string
          id?: string
          number_of_shares?: number
          purchase_price_per_share?: number
          refunded_at?: string | null
          share_class: string
          stripe_payment_intent_id?: string | null
          total_paid: number
          user_id: string
        }
        Update: {
          admitted_at?: string | null
          company_id?: string | null
          created_at?: string
          id?: string
          number_of_shares?: number
          purchase_price_per_share?: number
          refunded_at?: string | null
          share_class?: string
          stripe_payment_intent_id?: string | null
          total_paid?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shareholdings_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      site_codes: {
        Row: {
          code: string
          created_at: string
          id: string
          owner_id: string
          owner_type: string
          revoked: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          id?: string
          owner_id: string
          owner_type: string
          revoked?: boolean
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          id?: string
          owner_id?: string
          owner_type?: string
          revoked?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      site_sync_notifications: {
        Row: {
          cle: string
          created_at: string
          guild_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cle: string
          created_at?: string
          guild_id: string
          user_id: string
        }
        Update: {
          cle?: string
          created_at?: string
          guild_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_sync_notifications_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      starred_excerpt_reports: {
        Row: {
          created_at: string
          custom_reason: string | null
          excerpt_id: string
          id: string
          reason: string
          reported_by_user_id: string
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custom_reason?: string | null
          excerpt_id: string
          id?: string
          reason: string
          reported_by_user_id: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          custom_reason?: string | null
          excerpt_id?: string
          id?: string
          reason?: string
          reported_by_user_id?: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "starred_excerpt_reports_excerpt_id_fkey"
            columns: ["excerpt_id"]
            isOneToOne: false
            referencedRelation: "starred_excerpts"
            referencedColumns: ["id"]
          },
        ]
      }
      starred_excerpt_upvotes: {
        Row: {
          created_at: string
          excerpt_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          excerpt_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          excerpt_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "starred_excerpt_upvotes_excerpt_id_fkey"
            columns: ["excerpt_id"]
            isOneToOne: false
            referencedRelation: "starred_excerpts"
            referencedColumns: ["id"]
          },
        ]
      }
      starred_excerpts: {
        Row: {
          created_at: string
          created_by_user_id: string
          deleted_at: string | null
          excerpt_text: string
          id: string
          is_deleted: boolean
          is_from_agent: boolean
          message_id: string
          tags: Json | null
          thread_id: string
          title: string | null
          upvotes_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id: string
          deleted_at?: string | null
          excerpt_text: string
          id?: string
          is_deleted?: boolean
          is_from_agent?: boolean
          message_id: string
          tags?: Json | null
          thread_id: string
          title?: string | null
          upvotes_count?: number
        }
        Update: {
          created_at?: string
          created_by_user_id?: string
          deleted_at?: string | null
          excerpt_text?: string
          id?: string
          is_deleted?: boolean
          is_from_agent?: boolean
          message_id?: string
          tags?: Json | null
          thread_id?: string
          title?: string | null
          upvotes_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "starred_excerpts_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: false
            referencedRelation: "unit_chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "starred_excerpts_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "unit_chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      stewardship_requests: {
        Row: {
          created_at: string
          id: string
          invited_by_user_id: string | null
          kind: string
          motivation: string | null
          note: string | null
          requester_user_id: string
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          status: string
          territory_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invited_by_user_id?: string | null
          kind?: string
          motivation?: string | null
          note?: string | null
          requester_user_id: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
          territory_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_by_user_id?: string | null
          kind?: string
          motivation?: string | null
          note?: string | null
          requester_user_id?: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
          territory_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stewardship_requests_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      stripe_guild_events: {
        Row: {
          account_ref: string
          event_id: string
          received_at: string
          type: string
        }
        ComputedFields: never
        Insert: {
          account_ref: string
          event_id: string
          received_at?: string
          type: string
        }
        Update: {
          account_ref?: string
          event_id?: string
          received_at?: string
          type?: string
        }
        Relationships: []
      }
      subscription_plans: {
        Row: {
          ai_agents_enabled: boolean | null
          ai_muse_mode: string
          broadcast_enabled: boolean | null
          can_create_company: boolean
          can_create_territory: boolean | null
          code: string
          commission_discount_percentage: number
          created_at: string
          custom_guild_tools: boolean
          description: string | null
          free_quests_per_week: number
          fundraising_tools_enabled: boolean | null
          id: string
          is_public: boolean
          marketplace_fee_percent: number | null
          max_attachment_size_mb: number | null
          max_courses: number | null
          max_guild_memberships: number | null
          max_guilds_created: number | null
          max_pods: number | null
          max_services_active: number | null
          max_territories: number | null
          member_discount_percent: number
          memory_engine_enabled: boolean | null
          min_seats: number
          monthly_agent_interactions: number | null
          monthly_included_credits: number
          monthly_price_amount: number | null
          monthly_price_currency: string
          name: string
          partnership_proposals_enabled: boolean | null
          price_per_seat: boolean
          stripe_price_id: string | null
          territory_intelligence_enabled: boolean | null
          updated_at: string
          visibility_ranking: string
          xp_multiplier: number
          yearly_price_amount: number | null
        }
        ComputedFields: never
        Insert: {
          ai_agents_enabled?: boolean | null
          ai_muse_mode?: string
          broadcast_enabled?: boolean | null
          can_create_company?: boolean
          can_create_territory?: boolean | null
          code: string
          commission_discount_percentage?: number
          created_at?: string
          custom_guild_tools?: boolean
          description?: string | null
          free_quests_per_week?: number
          fundraising_tools_enabled?: boolean | null
          id?: string
          is_public?: boolean
          marketplace_fee_percent?: number | null
          max_attachment_size_mb?: number | null
          max_courses?: number | null
          max_guild_memberships?: number | null
          max_guilds_created?: number | null
          max_pods?: number | null
          max_services_active?: number | null
          max_territories?: number | null
          member_discount_percent?: number
          memory_engine_enabled?: boolean | null
          min_seats?: number
          monthly_agent_interactions?: number | null
          monthly_included_credits?: number
          monthly_price_amount?: number | null
          monthly_price_currency?: string
          name: string
          partnership_proposals_enabled?: boolean | null
          price_per_seat?: boolean
          stripe_price_id?: string | null
          territory_intelligence_enabled?: boolean | null
          updated_at?: string
          visibility_ranking?: string
          xp_multiplier?: number
          yearly_price_amount?: number | null
        }
        Update: {
          ai_agents_enabled?: boolean | null
          ai_muse_mode?: string
          broadcast_enabled?: boolean | null
          can_create_company?: boolean
          can_create_territory?: boolean | null
          code?: string
          commission_discount_percentage?: number
          created_at?: string
          custom_guild_tools?: boolean
          description?: string | null
          free_quests_per_week?: number
          fundraising_tools_enabled?: boolean | null
          id?: string
          is_public?: boolean
          marketplace_fee_percent?: number | null
          max_attachment_size_mb?: number | null
          max_courses?: number | null
          max_guild_memberships?: number | null
          max_guilds_created?: number | null
          max_pods?: number | null
          max_services_active?: number | null
          max_territories?: number | null
          member_discount_percent?: number
          memory_engine_enabled?: boolean | null
          min_seats?: number
          monthly_agent_interactions?: number | null
          monthly_included_credits?: number
          monthly_price_amount?: number | null
          monthly_price_currency?: string
          name?: string
          partnership_proposals_enabled?: boolean | null
          price_per_seat?: boolean
          stripe_price_id?: string | null
          territory_intelligence_enabled?: boolean | null
          updated_at?: string
          visibility_ranking?: string
          xp_multiplier?: number
          yearly_price_amount?: number | null
        }
        Relationships: []
      }
      task_assignees: {
        Row: {
          created_at: string
          id: string
          task_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          task_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          task_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_assignees_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "personal_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      territories: {
        Row: {
          allow_agent_crawling: boolean
          allow_agent_subscription: boolean
          auto_expand_perimeter: boolean
          coins_balance: number
          created_at: string
          created_by_user_id: string | null
          custom_perimeter_name: string | null
          deleted_at: string | null
          featured_order: number | null
          feedpoint_default_guilds: boolean
          feedpoint_default_partner_entities: boolean
          feedpoint_default_posts: boolean
          feedpoint_default_quests: boolean
          feedpoint_default_services: boolean
          gameb_tokens_balance: number
          geojson: Json | null
          granularity:
            | Database["public"]["Enums"]["territorial_granularity"]
            | null
          id: string
          is_deleted: boolean
          latitude: number | null
          level: Database["public"]["Enums"]["territory_level"]
          logo_url: string | null
          longitude: number | null
          name: string
          name_i18n: NonNullable<Json>
          official_code: string | null
          parent_id: string | null
          precision_level: Database["public"]["Enums"]["territorial_precision_level"]
          public_visibility: string
          slug: string | null
          stats: Json | null
          summary: string | null
          updated_at: string
          value_factor: number
          web_scopes: string[]
          web_tags: string[]
        }
        ComputedFields: never
        Insert: {
          allow_agent_crawling?: boolean
          allow_agent_subscription?: boolean
          auto_expand_perimeter?: boolean
          coins_balance?: number
          created_at?: string
          created_by_user_id?: string | null
          custom_perimeter_name?: string | null
          deleted_at?: string | null
          featured_order?: number | null
          feedpoint_default_guilds?: boolean
          feedpoint_default_partner_entities?: boolean
          feedpoint_default_posts?: boolean
          feedpoint_default_quests?: boolean
          feedpoint_default_services?: boolean
          gameb_tokens_balance?: number
          geojson?: Json | null
          granularity?:
            | Database["public"]["Enums"]["territorial_granularity"]
            | null
          id?: string
          is_deleted?: boolean
          latitude?: number | null
          level?: Database["public"]["Enums"]["territory_level"]
          logo_url?: string | null
          longitude?: number | null
          name: string
          name_i18n?: NonNullable<Json>
          official_code?: string | null
          parent_id?: string | null
          precision_level?: Database["public"]["Enums"]["territorial_precision_level"]
          public_visibility?: string
          slug?: string | null
          stats?: Json | null
          summary?: string | null
          updated_at?: string
          value_factor?: number
          web_scopes?: string[]
          web_tags?: string[]
        }
        Update: {
          allow_agent_crawling?: boolean
          allow_agent_subscription?: boolean
          auto_expand_perimeter?: boolean
          coins_balance?: number
          created_at?: string
          created_by_user_id?: string | null
          custom_perimeter_name?: string | null
          deleted_at?: string | null
          featured_order?: number | null
          feedpoint_default_guilds?: boolean
          feedpoint_default_partner_entities?: boolean
          feedpoint_default_posts?: boolean
          feedpoint_default_quests?: boolean
          feedpoint_default_services?: boolean
          gameb_tokens_balance?: number
          geojson?: Json | null
          granularity?:
            | Database["public"]["Enums"]["territorial_granularity"]
            | null
          id?: string
          is_deleted?: boolean
          latitude?: number | null
          level?: Database["public"]["Enums"]["territory_level"]
          logo_url?: string | null
          longitude?: number | null
          name?: string
          name_i18n?: NonNullable<Json>
          official_code?: string | null
          parent_id?: string | null
          precision_level?: Database["public"]["Enums"]["territorial_precision_level"]
          public_visibility?: string
          slug?: string | null
          stats?: Json | null
          summary?: string | null
          updated_at?: string
          value_factor?: number
          web_scopes?: string[]
          web_tags?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "territories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      territory_chat_logs: {
        Row: {
          attachment_name: string | null
          attachment_size: number | null
          attachment_type: string | null
          attachment_url: string | null
          content: string
          created_at: string
          id: string
          is_knowledge_contribution: boolean
          linked_memory_entry_id: string | null
          message_role: string
          territory_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string | null
          attachment_size?: number | null
          attachment_type?: string | null
          attachment_url?: string | null
          content: string
          created_at?: string
          id?: string
          is_knowledge_contribution?: boolean
          linked_memory_entry_id?: string | null
          message_role: string
          territory_id: string
          user_id?: string | null
        }
        Update: {
          attachment_name?: string | null
          attachment_size?: number | null
          attachment_type?: string | null
          attachment_url?: string | null
          content?: string
          created_at?: string
          id?: string
          is_knowledge_contribution?: boolean
          linked_memory_entry_id?: string | null
          message_role?: string
          territory_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "territory_chat_logs_linked_memory_entry_id_fkey"
            columns: ["linked_memory_entry_id"]
            isOneToOne: false
            referencedRelation: "territory_memory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "territory_chat_logs_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      territory_closure: {
        Row: {
          ancestor_id: string
          depth: number
          descendant_id: string
        }
        ComputedFields: never
        Insert: {
          ancestor_id: string
          depth?: number
          descendant_id: string
        }
        Update: {
          ancestor_id?: string
          depth?: number
          descendant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "territory_closure_ancestor_id_fkey"
            columns: ["ancestor_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "territory_closure_descendant_id_fkey"
            columns: ["descendant_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      territory_dataset_matches: {
        Row: {
          created_at: string
          dataset_id: string
          fetched_summary: Json | null
          id: string
          is_active: boolean
          last_fetched_at: string | null
          match_level: string
          matched_granularity: string
          territory_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dataset_id: string
          fetched_summary?: Json | null
          id?: string
          is_active?: boolean
          last_fetched_at?: string | null
          match_level?: string
          matched_granularity: string
          territory_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          dataset_id?: string
          fetched_summary?: Json | null
          id?: string
          is_active?: boolean
          last_fetched_at?: string | null
          match_level?: string
          matched_granularity?: string
          territory_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "territory_dataset_matches_dataset_id_fkey"
            columns: ["dataset_id"]
            isOneToOne: false
            referencedRelation: "environmental_datasets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "territory_dataset_matches_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      territory_excerpt_reports: {
        Row: {
          created_at: string
          custom_reason: string | null
          excerpt_id: string
          id: string
          reason: string
          reported_by_user_id: string
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          custom_reason?: string | null
          excerpt_id: string
          id?: string
          reason: string
          reported_by_user_id: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          custom_reason?: string | null
          excerpt_id?: string
          id?: string
          reason?: string
          reported_by_user_id?: string
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "territory_excerpt_reports_excerpt_id_fkey"
            columns: ["excerpt_id"]
            isOneToOne: false
            referencedRelation: "territory_excerpts"
            referencedColumns: ["id"]
          },
        ]
      }
      territory_excerpt_upvotes: {
        Row: {
          created_at: string
          excerpt_id: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          excerpt_id: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          excerpt_id?: string
          id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "territory_excerpt_upvotes_excerpt_id_fkey"
            columns: ["excerpt_id"]
            isOneToOne: false
            referencedRelation: "territory_excerpts"
            referencedColumns: ["id"]
          },
        ]
      }
      territory_excerpts: {
        Row: {
          created_at: string
          created_by_user_id: string | null
          deleted_at: string | null
          id: string
          is_deleted: boolean
          source_chat_log_id: string | null
          source_event_id: string | null
          source_memory_entry_id: string | null
          source_prompt: string | null
          source_quest_id: string | null
          synthesis: string | null
          territory_id: string
          text: string
          updated_at: string
          upvote_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by_user_id?: string | null
          deleted_at?: string | null
          id?: string
          is_deleted?: boolean
          source_chat_log_id?: string | null
          source_event_id?: string | null
          source_memory_entry_id?: string | null
          source_prompt?: string | null
          source_quest_id?: string | null
          synthesis?: string | null
          territory_id: string
          text: string
          updated_at?: string
          upvote_count?: number
        }
        Update: {
          created_at?: string
          created_by_user_id?: string | null
          deleted_at?: string | null
          id?: string
          is_deleted?: boolean
          source_chat_log_id?: string | null
          source_event_id?: string | null
          source_memory_entry_id?: string | null
          source_prompt?: string | null
          source_quest_id?: string | null
          synthesis?: string | null
          territory_id?: string
          text?: string
          updated_at?: string
          upvote_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "territory_excerpts_source_memory_entry_id_fkey"
            columns: ["source_memory_entry_id"]
            isOneToOne: false
            referencedRelation: "territory_memory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "territory_excerpts_source_quest_id_fkey"
            columns: ["source_quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "territory_excerpts_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      territory_memory: {
        Row: {
          ai_score: number
          category: string
          content: string
          created_at: string
          created_by_user_id: string
          human_score: number | null
          id: string
          is_included_in_summary: boolean
          tags: string[] | null
          territory_id: string
          title: string
          updated_at: string
          used_in_last_summary_at: string | null
          visibility: string
        }
        ComputedFields: never
        Insert: {
          ai_score?: number
          category?: string
          content: string
          created_at?: string
          created_by_user_id: string
          human_score?: number | null
          id?: string
          is_included_in_summary?: boolean
          tags?: string[] | null
          territory_id: string
          title: string
          updated_at?: string
          used_in_last_summary_at?: string | null
          visibility?: string
        }
        Update: {
          ai_score?: number
          category?: string
          content?: string
          created_at?: string
          created_by_user_id?: string
          human_score?: number | null
          id?: string
          is_included_in_summary?: boolean
          tags?: string[] | null
          territory_id?: string
          title?: string
          updated_at?: string
          used_in_last_summary_at?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "territory_memory_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      territory_natural_scans: {
        Row: {
          attempts: number
          found: number | null
          last_error: string | null
          next_try_at: string
          status: string
          territory_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          found?: number | null
          last_error?: string | null
          next_try_at?: string
          status?: string
          territory_id: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          found?: number | null
          last_error?: string | null
          next_try_at?: string
          status?: string
          territory_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "territory_natural_scans_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: true
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      territory_summaries: {
        Row: {
          based_on_memory_ids: Json | null
          content: string
          created_at: string
          generated_at: string
          generated_by: string
          id: string
          summary_type: string
          territory_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          based_on_memory_ids?: Json | null
          content?: string
          created_at?: string
          generated_at?: string
          generated_by?: string
          id?: string
          summary_type?: string
          territory_id: string
          updated_at?: string
        }
        Update: {
          based_on_memory_ids?: Json | null
          content?: string
          created_at?: string
          generated_at?: string
          generated_by?: string
          id?: string
          summary_type?: string
          territory_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "territory_summaries_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      territory_token_flows: {
        Row: {
          amount: number
          created_at: string
          id: string
          quest_id: string | null
          territory_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          id?: string
          quest_id?: string | null
          territory_id: string
          type?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          quest_id?: string | null
          territory_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "territory_token_flows_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "territory_token_flows_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      territorygame_events: {
        Row: {
          created_at: string
          event: string
          id: number
          lang: string | null
          level: number | null
          session_id: string
          step: string | null
          territory: string | null
          user_id: string | null
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event: string
          id?: never
          lang?: string | null
          level?: number | null
          session_id: string
          step?: string | null
          territory?: string | null
          user_id?: string | null
          value?: string | null
        }
        Update: {
          created_at?: string
          event?: string
          id?: never
          lang?: string | null
          level?: number | null
          session_id?: string
          step?: string | null
          territory?: string | null
          user_id?: string | null
          value?: string | null
        }
        Relationships: []
      }
      territorygame_scores: {
        Row: {
          best: NonNullable<Json>
          created_at: string
          player_id: string
          plays: number
          pseudo: string
          secret_hash: string
          total: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          best?: NonNullable<Json>
          created_at?: string
          player_id: string
          plays?: number
          pseudo: string
          secret_hash: string
          total?: number
          updated_at?: string
        }
        Update: {
          best?: NonNullable<Json>
          created_at?: string
          player_id?: string
          plays?: number
          pseudo?: string
          secret_hash?: string
          total?: number
          updated_at?: string
        }
        Relationships: []
      }
      topic_features: {
        Row: {
          added_by_user_id: string
          created_at: string
          id: string
          target_id: string
          target_type: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          added_by_user_id: string
          created_at?: string
          id?: string
          target_id: string
          target_type: string
          topic_id: string
        }
        Update: {
          added_by_user_id?: string
          created_at?: string
          id?: string
          target_id?: string
          target_type?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_features_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_stewards: {
        Row: {
          created_at: string
          ends_at: string | null
          id: string
          role: string
          source: string
          topic_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_at?: string | null
          id?: string
          role?: string
          source?: string
          topic_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          ends_at?: string | null
          id?: string
          role?: string
          source?: string
          topic_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_stewards_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topics: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          is_deleted: boolean
          name: string
          slug: string
          universe_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_deleted?: boolean
          name: string
          slug: string
          universe_type?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_deleted?: boolean
          name?: string
          slug?: string
          universe_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      trust_edge_useful_marks: {
        Row: {
          created_at: string
          id: string
          trust_edge_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          trust_edge_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          trust_edge_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trust_edge_useful_marks_trust_edge_id_fkey"
            columns: ["trust_edge_id"]
            isOneToOne: false
            referencedRelation: "open_trust_edges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trust_edge_useful_marks_trust_edge_id_fkey"
            columns: ["trust_edge_id"]
            isOneToOne: false
            referencedRelation: "trust_edges"
            referencedColumns: ["id"]
          },
        ]
      }
      trust_edges: {
        Row: {
          context_guild_id: string | null
          context_quest_id: string | null
          context_territory_id: string | null
          created_at: string
          created_by: string
          creator_credit_granted: boolean
          edge_type: Database["public"]["Enums"]["trust_edge_type"]
          evidence_url: string | null
          from_node_id: string
          from_node_type: Database["public"]["Enums"]["trust_node_type"]
          id: string
          last_confirmed_at: string | null
          mutual_credit_granted: boolean
          note: string | null
          renewal_credit_granted: boolean
          renewal_notified_at: string | null
          score: number
          status: Database["public"]["Enums"]["trust_status"]
          tags: string[] | null
          to_node_id: string
          to_node_type: Database["public"]["Enums"]["trust_node_type"]
          updated_at: string
          useful_credit_granted: boolean
          visibility: Database["public"]["Enums"]["trust_visibility"]
        }
        ComputedFields: never
        Insert: {
          context_guild_id?: string | null
          context_quest_id?: string | null
          context_territory_id?: string | null
          created_at?: string
          created_by: string
          creator_credit_granted?: boolean
          edge_type: Database["public"]["Enums"]["trust_edge_type"]
          evidence_url?: string | null
          from_node_id: string
          from_node_type: Database["public"]["Enums"]["trust_node_type"]
          id?: string
          last_confirmed_at?: string | null
          mutual_credit_granted?: boolean
          note?: string | null
          renewal_credit_granted?: boolean
          renewal_notified_at?: string | null
          score?: number
          status?: Database["public"]["Enums"]["trust_status"]
          tags?: string[] | null
          to_node_id: string
          to_node_type: Database["public"]["Enums"]["trust_node_type"]
          updated_at?: string
          useful_credit_granted?: boolean
          visibility?: Database["public"]["Enums"]["trust_visibility"]
        }
        Update: {
          context_guild_id?: string | null
          context_quest_id?: string | null
          context_territory_id?: string | null
          created_at?: string
          created_by?: string
          creator_credit_granted?: boolean
          edge_type?: Database["public"]["Enums"]["trust_edge_type"]
          evidence_url?: string | null
          from_node_id?: string
          from_node_type?: Database["public"]["Enums"]["trust_node_type"]
          id?: string
          last_confirmed_at?: string | null
          mutual_credit_granted?: boolean
          note?: string | null
          renewal_credit_granted?: boolean
          renewal_notified_at?: string | null
          score?: number
          status?: Database["public"]["Enums"]["trust_status"]
          tags?: string[] | null
          to_node_id?: string
          to_node_type?: Database["public"]["Enums"]["trust_node_type"]
          updated_at?: string
          useful_credit_granted?: boolean
          visibility?: Database["public"]["Enums"]["trust_visibility"]
        }
        Relationships: [
          {
            foreignKeyName: "trust_edges_context_guild_id_fkey"
            columns: ["context_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trust_edges_context_quest_id_fkey"
            columns: ["context_quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trust_edges_context_territory_id_fkey"
            columns: ["context_territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_agents: {
        Row: {
          admitted_at: string
          admitted_by_user_id: string
          agent_id: string
          free_for: string
          id: string
          is_active: boolean
          unit_id: string
          unit_type: string
        }
        ComputedFields: never
        Insert: {
          admitted_at?: string
          admitted_by_user_id: string
          agent_id: string
          free_for?: string
          id?: string
          is_active?: boolean
          unit_id: string
          unit_type: string
        }
        Update: {
          admitted_at?: string
          admitted_by_user_id?: string
          agent_id?: string
          free_for?: string
          id?: string
          is_active?: boolean
          unit_id?: string
          unit_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_agents_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_availability: {
        Row: {
          availability_mode: string
          created_at: string
          exceptions: NonNullable<Json>
          id: string
          max_bookings_per_day: number | null
          unit_id: string
          unit_type: string
          updated_at: string
          weekly_schedule: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          availability_mode?: string
          created_at?: string
          exceptions?: NonNullable<Json>
          id?: string
          max_bookings_per_day?: number | null
          unit_id: string
          unit_type: string
          updated_at?: string
          weekly_schedule?: NonNullable<Json>
        }
        Update: {
          availability_mode?: string
          created_at?: string
          exceptions?: NonNullable<Json>
          id?: string
          max_bookings_per_day?: number | null
          unit_id?: string
          unit_type?: string
          updated_at?: string
          weekly_schedule?: NonNullable<Json>
        }
        Relationships: []
      }
      unit_chat_messages: {
        Row: {
          created_at: string
          id: string
          message_text: string
          metadata_json: Json | null
          sender_type: string
          sender_user_id: string | null
          thread_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message_text: string
          metadata_json?: Json | null
          sender_type?: string
          sender_user_id?: string | null
          thread_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message_text?: string
          metadata_json?: Json | null
          sender_type?: string
          sender_user_id?: string | null
          thread_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_chat_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "unit_chat_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      unit_chat_threads: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      unit_credit_transactions: {
        Row: {
          amount: number
          created_at: string
          created_by_user_id: string
          id: string
          note: string | null
          quest_id: string | null
          type: string
          unit_id: string
          unit_type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by_user_id: string
          id?: string
          note?: string | null
          quest_id?: string | null
          type: string
          unit_id: string
          unit_type: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by_user_id?: string
          id?: string
          note?: string | null
          quest_id?: string | null
          type?: string
          unit_id?: string
          unit_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "unit_credit_transactions_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      user_blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
          id: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
          id?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
          id?: string
        }
        Relationships: []
      }
      user_guild_favorites: {
        Row: {
          created_at: string
          guild_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guild_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          guild_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_guild_favorites_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      user_guild_memberships: {
        Row: {
          amount_paid_cents: number | null
          cancel_at_period_end: boolean
          chosen_fee_credits: number | null
          currency: string | null
          current_period_end: string | null
          guild_id: string
          id: string
          joined_at: string
          last_payment_at: string | null
          membership_expires_at: string | null
          payer_user_id: string | null
          plan_code: string | null
          renewal_reminder_sent_for: string | null
          role: string
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paid_cents?: number | null
          cancel_at_period_end?: boolean
          chosen_fee_credits?: number | null
          currency?: string | null
          current_period_end?: string | null
          guild_id: string
          id?: string
          joined_at?: string
          last_payment_at?: string | null
          membership_expires_at?: string | null
          payer_user_id?: string | null
          plan_code?: string | null
          renewal_reminder_sent_for?: string | null
          role?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          user_id: string
        }
        Update: {
          amount_paid_cents?: number | null
          cancel_at_period_end?: boolean
          chosen_fee_credits?: number | null
          currency?: string | null
          current_period_end?: string | null
          guild_id?: string
          id?: string
          joined_at?: string
          last_payment_at?: string | null
          membership_expires_at?: string | null
          payer_user_id?: string | null
          plan_code?: string | null
          renewal_reminder_sent_for?: string | null
          role?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_guild_memberships_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      user_guild_plans: {
        Row: {
          amount_paid_cents: number | null
          cancel_at_period_end: boolean
          chosen_fee_credits: number | null
          created_at: string
          currency: string | null
          current_period_end: string | null
          guild_id: string
          id: string
          last_payment_at: string | null
          membership_expires_at: string | null
          payer_user_id: string | null
          plan_code: string
          renewal_reminder_sent_for: string | null
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paid_cents?: number | null
          cancel_at_period_end?: boolean
          chosen_fee_credits?: number | null
          created_at?: string
          currency?: string | null
          current_period_end?: string | null
          guild_id: string
          id?: string
          last_payment_at?: string | null
          membership_expires_at?: string | null
          payer_user_id?: string | null
          plan_code: string
          renewal_reminder_sent_for?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_paid_cents?: number | null
          cancel_at_period_end?: boolean
          chosen_fee_credits?: number | null
          created_at?: string
          currency?: string | null
          current_period_end?: string | null
          guild_id?: string
          id?: string
          last_payment_at?: string | null
          membership_expires_at?: string | null
          payer_user_id?: string | null
          plan_code?: string
          renewal_reminder_sent_for?: string | null
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_guild_plans_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
        ]
      }
      user_home_widgets: {
        Row: {
          updated_at: string
          user_id: string
          widgets: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          updated_at?: string
          user_id: string
          widgets?: NonNullable<Json>
        }
        Update: {
          updated_at?: string
          user_id?: string
          widgets?: NonNullable<Json>
        }
        Relationships: []
      }
      user_milestones: {
        Row: {
          acknowledged_at: string | null
          completed_at: string | null
          created_at: string
          evidence: NonNullable<Json>
          id: string
          milestone_id: string
          reward_delivered: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          completed_at?: string | null
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          milestone_id: string
          reward_delivered?: boolean
          user_id: string
        }
        Update: {
          acknowledged_at?: string | null
          completed_at?: string | null
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          milestone_id?: string
          reward_delivered?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_milestones_milestone_id_fkey"
            columns: ["milestone_id"]
            isOneToOne: false
            referencedRelation: "milestones"
            referencedColumns: ["id"]
          },
        ]
      }
      user_pinned_quests: {
        Row: {
          pinned_at: string
          quest_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          pinned_at?: string
          quest_id: string
          user_id: string
        }
        Update: {
          pinned_at?: string
          quest_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_pinned_quests_quest_id_fkey"
            columns: ["quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_spoken_languages: {
        Row: {
          created_at: string
          id: string
          language_code: string
          sort_order: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          language_code: string
          sort_order?: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          language_code?: string
          sort_order?: number
          user_id?: string
        }
        Relationships: []
      }
      user_subscriptions: {
        Row: {
          billing_interval: string | null
          canceled_at: string | null
          created_at: string
          entity_subscription_id: string | null
          id: string
          is_current: boolean
          member_discount: boolean
          plan_id: string
          started_at: string
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_subscription_id: string | null
          updated_at: string
          user_id: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          billing_interval?: string | null
          canceled_at?: string | null
          created_at?: string
          entity_subscription_id?: string | null
          id?: string
          is_current?: boolean
          member_discount?: boolean
          plan_id: string
          started_at?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id: string
          valid_until?: string | null
        }
        Update: {
          billing_interval?: string | null
          canceled_at?: string | null
          created_at?: string
          entity_subscription_id?: string | null
          id?: string
          is_current?: boolean
          member_discount?: boolean
          plan_id?: string
          started_at?: string
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_subscription_id?: string | null
          updated_at?: string
          user_id?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_subscriptions_entity_subscription_id_fkey"
            columns: ["entity_subscription_id"]
            isOneToOne: false
            referencedRelation: "entity_subscriptions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      user_tab_preferences: {
        Row: {
          created_at: string
          id: string
          tab_order: string[]
          updated_at: string
          user_id: string
          view_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          tab_order?: string[]
          updated_at?: string
          user_id: string
          view_key: string
        }
        Update: {
          created_at?: string
          id?: string
          tab_order?: string[]
          updated_at?: string
          user_id?: string
          view_key?: string
        }
        Relationships: []
      }
      user_territories: {
        Row: {
          attachment_type: string
          id: string
          is_primary: boolean
          territory_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_type?: string
          id?: string
          is_primary?: boolean
          territory_id: string
          user_id: string
        }
        Update: {
          attachment_type?: string
          id?: string
          is_primary?: boolean
          territory_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_territories_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      user_topics: {
        Row: {
          id: string
          topic_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          topic_id: string
          user_id: string
        }
        Update: {
          id?: string
          topic_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_topics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      user_work_items: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          today_goal_at: string | null
          updated_at: string
          user_id: string
          work_state: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          today_goal_at?: string | null
          updated_at?: string
          user_id: string
          work_state?: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          today_goal_at?: string | null
          updated_at?: string
          user_id?: string
          work_state?: string
        }
        Relationships: []
      }
      vision_bank: {
        Row: {
          activated_at: string | null
          activated_by: string | null
          created_at: string
          guild_id: string | null
          id: string
          seasonal_relevance: string | null
          status: string
          tags: string[]
          territory_id: string | null
          user_id: string
          visibility: string
          vision_text: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          activated_by?: string | null
          created_at?: string
          guild_id?: string | null
          id?: string
          seasonal_relevance?: string | null
          status?: string
          tags?: string[]
          territory_id?: string | null
          user_id: string
          visibility?: string
          vision_text: string
        }
        Update: {
          activated_at?: string | null
          activated_by?: string | null
          created_at?: string
          guild_id?: string | null
          id?: string
          seasonal_relevance?: string | null
          status?: string
          tags?: string[]
          territory_id?: string | null
          user_id?: string
          visibility?: string
          vision_text?: string
        }
        Relationships: [
          {
            foreignKeyName: "vision_bank_guild_id_fkey"
            columns: ["guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vision_bank_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      website_pages: {
        Row: {
          created_at: string
          id: string
          page_type: string
          slug: string
          sort_order: number
          title: string
          updated_at: string
          website_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          page_type?: string
          slug: string
          sort_order?: number
          title: string
          updated_at?: string
          website_id: string
        }
        Update: {
          created_at?: string
          id?: string
          page_type?: string
          slug?: string
          sort_order?: number
          title?: string
          updated_at?: string
          website_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "website_pages_website_id_fkey"
            columns: ["website_id"]
            isOneToOne: false
            referencedRelation: "websites"
            referencedColumns: ["id"]
          },
        ]
      }
      website_sections: {
        Row: {
          body_markdown: string | null
          created_at: string
          filters: Json | null
          id: string
          layout: string | null
          page_id: string
          selected_ids: string[] | null
          sort_order: number
          source: string
          subtitle: string | null
          title: string | null
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body_markdown?: string | null
          created_at?: string
          filters?: Json | null
          id?: string
          layout?: string | null
          page_id: string
          selected_ids?: string[] | null
          sort_order?: number
          source?: string
          subtitle?: string | null
          title?: string | null
          type: string
          updated_at?: string
        }
        Update: {
          body_markdown?: string | null
          created_at?: string
          filters?: Json | null
          id?: string
          layout?: string | null
          page_id?: string
          selected_ids?: string[] | null
          sort_order?: number
          source?: string
          subtitle?: string | null
          title?: string | null
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "website_sections_page_id_fkey"
            columns: ["page_id"]
            isOneToOne: false
            referencedRelation: "website_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      websites: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_published: boolean
          owner_id: string
          owner_type: string
          slug: string
          subtitle: string | null
          theme: NonNullable<Json>
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_published?: boolean
          owner_id: string
          owner_type: string
          slug: string
          subtitle?: string | null
          theme?: NonNullable<Json>
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_published?: boolean
          owner_id?: string
          owner_type?: string
          slug?: string
          subtitle?: string | null
          theme?: NonNullable<Json>
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      weekly_usage: {
        Row: {
          created_at: string
          id: string
          quests_created_count: number
          updated_at: string
          user_id: string
          week_start_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          quests_created_count?: number
          updated_at?: string
          user_id: string
          week_start_date: string
        }
        Update: {
          created_at?: string
          id?: string
          quests_created_count?: number
          updated_at?: string
          user_id?: string
          week_start_date?: string
        }
        Relationships: []
      }
      xp_events: {
        Row: {
          amount: number
          created_at: string
          id: string
          related_entity_id: string | null
          related_entity_type: string | null
          territory_id: string | null
          topic_id: string | null
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          related_entity_id?: string | null
          related_entity_type?: string | null
          territory_id?: string | null
          topic_id?: string | null
          type: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          related_entity_id?: string | null
          related_entity_type?: string | null
          territory_id?: string | null
          topic_id?: string | null
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "xp_events_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "xp_events_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      xp_reward_claims: {
        Row: {
          actor_id: string | null
          claim_key: string
          created_at: string
          credits: number
          entity_id: string
          id: string
          kind: string
          reward_type: string
          user_id: string
          xp: number
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          claim_key: string
          created_at?: string
          credits?: number
          entity_id: string
          id?: string
          kind: string
          reward_type: string
          user_id: string
          xp?: number
        }
        Update: {
          actor_id?: string | null
          claim_key?: string
          created_at?: string
          credits?: number
          entity_id?: string
          id?: string
          kind?: string
          reward_type?: string
          user_id?: string
          xp?: number
        }
        Relationships: []
      }
      xp_reward_scale: {
        Row: {
          amount: number
          updated_at: string
          xp_type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          updated_at?: string
          xp_type: string
        }
        Update: {
          amount?: number
          updated_at?: string
          xp_type?: string
        }
        Relationships: []
      }
      xp_transactions: {
        Row: {
          amount_xp: number
          created_at: string
          description: string | null
          id: string
          related_entity_id: string | null
          related_entity_type: string | null
          type: Database["public"]["Enums"]["xp_transaction_type"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_xp: number
          created_at?: string
          description?: string | null
          id?: string
          related_entity_id?: string | null
          related_entity_type?: string | null
          type: Database["public"]["Enums"]["xp_transaction_type"]
          user_id: string
        }
        Update: {
          amount_xp?: number
          created_at?: string
          description?: string | null
          id?: string
          related_entity_id?: string | null
          related_entity_type?: string | null
          type?: Database["public"]["Enums"]["xp_transaction_type"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      economy_stats: {
        Row: {
          active_holders: number | null
          monthly_faded: number | null
          monthly_minted: number | null
          total_credits_in_circulation: number | null
          total_lifetime_faded: number | null
          treasury_balance: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      graph_edges: {
        Row: {
          created_at: string | null
          id: string | null
          relation_type: string | null
          source_id: string | null
          source_type: string | null
          target_id: string | null
          target_type: string | null
          updated_at: string | null
          visibility: string | null
          weight: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      open_trust_edges: {
        Row: {
          context_guild_id: string | null
          context_quest_id: string | null
          context_territory_id: string | null
          edge_type: string | null
          evidence_count: number | null
          from_id: string | null
          from_type: string | null
          id: string | null
          last_updated_at: string | null
          status: string | null
          tags: string[] | null
          to_id: string | null
          to_type: string | null
          visibility: string | null
          weight: number | null
        }
        ComputedFields: never
        Insert: {
          context_guild_id?: string | null
          context_quest_id?: string | null
          context_territory_id?: string | null
          edge_type?: never
          evidence_count?: never
          from_id?: string | null
          from_type?: never
          id?: string | null
          last_updated_at?: string | null
          status?: never
          tags?: string[] | null
          to_id?: string | null
          to_type?: never
          visibility?: never
          weight?: never
        }
        Update: {
          context_guild_id?: string | null
          context_quest_id?: string | null
          context_territory_id?: string | null
          edge_type?: never
          evidence_count?: never
          from_id?: string | null
          from_type?: never
          id?: string | null
          last_updated_at?: string | null
          status?: never
          tags?: string[] | null
          to_id?: string | null
          to_type?: never
          visibility?: never
          weight?: never
        }
        Relationships: [
          {
            foreignKeyName: "trust_edges_context_guild_id_fkey"
            columns: ["context_guild_id"]
            isOneToOne: false
            referencedRelation: "guilds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trust_edges_context_quest_id_fkey"
            columns: ["context_quest_id"]
            isOneToOne: false
            referencedRelation: "quests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trust_edges_context_territory_id_fkey"
            columns: ["context_territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles_public: {
        Row: {
          allow_wall_comments: boolean | null
          avatar_url: string | null
          bio: string | null
          contribution_index: number | null
          created_at: string | null
          current_plan_code: string | null
          filter_by_houses: boolean | null
          governance_weight: number | null
          has_completed_onboarding: boolean | null
          headline: string | null
          is_cooperative_member: boolean | null
          location: string | null
          name: string | null
          persona_type: string | null
          role: string | null
          total_shares_a: number | null
          total_shares_b: number | null
          updated_at: string | null
          user_id: string | null
          xp: number | null
          xp_level: number | null
          xp_recent_12m: number | null
        }
        ComputedFields: never
        Insert: {
          allow_wall_comments?: boolean | null
          avatar_url?: string | null
          bio?: string | null
          contribution_index?: number | null
          created_at?: string | null
          current_plan_code?: string | null
          filter_by_houses?: boolean | null
          governance_weight?: number | null
          has_completed_onboarding?: boolean | null
          headline?: string | null
          is_cooperative_member?: boolean | null
          location?: string | null
          name?: string | null
          persona_type?: string | null
          role?: string | null
          total_shares_a?: number | null
          total_shares_b?: number | null
          updated_at?: string | null
          user_id?: string | null
          xp?: number | null
          xp_level?: number | null
          xp_recent_12m?: number | null
        }
        Update: {
          allow_wall_comments?: boolean | null
          avatar_url?: string | null
          bio?: string | null
          contribution_index?: number | null
          created_at?: string | null
          current_plan_code?: string | null
          filter_by_houses?: boolean | null
          governance_weight?: number | null
          has_completed_onboarding?: boolean | null
          headline?: string | null
          is_cooperative_member?: boolean | null
          location?: string | null
          name?: string | null
          persona_type?: string | null
          role?: string | null
          total_shares_a?: number | null
          total_shares_b?: number | null
          updated_at?: string | null
          user_id?: string | null
          xp?: number | null
          xp_level?: number | null
          xp_recent_12m?: number | null
        }
        Relationships: []
      }
      territory_natural_systems_summary: {
        Row: {
          avg_health_index: number | null
          avg_regenerative_potential: number | null
          avg_resilience_index: number | null
          forest_count: number | null
          linked_quests_count: number | null
          other_count: number | null
          pollinator_network_count: number | null
          river_count: number | null
          soil_system_count: number | null
          species_guild_count: number | null
          territory_id: string | null
          total_systems: number | null
          wetland_count: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "natural_systems_territory_id_fkey"
            columns: ["territory_id"]
            isOneToOne: false
            referencedRelation: "territories"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      accept_need_suggestion: {
        Args: { _suggestion_id: string }
        Returns: string
      }
      accept_quest_cadre: {
        Args: { p_quest_id: string; p_version: number }
        Returns: undefined
      }
      accept_skill_nuance: { Args: { p_id: string }; Returns: undefined }
      account_deletion_apply: {
        Args: {
          p_action: string
          p_column: string
          p_table: string
          p_value: string
        }
        Returns: number
      }
      account_deletion_blockers: {
        Args: { p_user?: string }
        Returns: {
          entity_id: string
          entity_type: string
          kind: string
          label: string
        }[]
      }
      account_deletion_plan: {
        Args: Record<PropertyKey, never>
        Returns: {
          action: string
          column_name: string
          step: number
          table_name: string
        }[]
      }
      activate_guild_quest_proposal: {
        Args: { p_decided_by: string; p_note?: string; p_proposal_id: string }
        Returns: string
      }
      actor_entity_match: {
        Args: { p_exclude_guild?: string; p_name: string; p_url: string }
        Returns: {
          entity_id: string
          entity_type: string
          name: string
        }[]
      }
      add_assistant_actor: {
        Args: {
          p_entity_id?: string
          p_entity_type?: string
          p_proposal_id: string
        }
        Returns: Json
      }
      add_methodology_document: {
        Args: {
          p_excerpt?: string
          p_kind: string
          p_license?: string
          p_methodology_id: string
          p_storage_path?: string
          p_title: string
          p_url?: string
        }
        Returns: string
      }
      admin_coin_withdrawals: {
        Args: { p_limit?: number }
        Returns: {
          admin_note: string
          amount_fiat: number
          amount_tokens: number
          avatar_url: string
          can_mark: boolean
          completed_at: string
          connect_ready: boolean
          created_at: string
          currency: string
          current_rate: number
          id: string
          manually_resolved: boolean
          own_request: boolean
          processed_at: string
          refunded: boolean
          reserved: boolean
          reviewed_at: string
          reviewer_name: string
          status: string
          user_id: string
          user_name: string
        }[]
      }
      admin_company_duplicates: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          group_key: string
          has_money_refs: boolean
          id: string
          logo_url: string
          member_count: number
          money_ref: string
          name: string
          reason: string
          topic_count: number
          website_url: string
        }[]
      }
      admin_company_to_guild: {
        Args: { _company: string; _kind?: string }
        Returns: Json
      }
      admin_company_to_guild_preview: {
        Args: { _company: string }
        Returns: Json
      }
      admin_deduct_ctg: {
        Args: {
          p_admin_id: string
          p_amount: number
          p_note?: string
          p_user_id: string
        }
        Returns: Json
      }
      admin_grant_ctg: {
        Args: {
          p_admin_id: string
          p_amount: number
          p_note?: string
          p_user_id: string
        }
        Returns: Json
      }
      admin_merge_companies: {
        Args: { _drop: string[]; _keep: string }
        Returns: Json
      }
      admin_profile_balances: { Args: { p_limit?: number }; Returns: Json }
      admin_quest_credit_escrows: {
        Args: Record<PropertyKey, never>
        Returns: {
          backed: number
          closed_at: string
          escrow_credits: number
          is_deleted: boolean
          quest_id: string
          remainder_deadline: string
          remainder_status: string
          status: string
          title: string
          unbacked: number
        }[]
      }
      affiliation_category: {
        Args: { p_entity_id: string; p_entity_type: string; p_guild_id: string }
        Returns: Json
      }
      affiliation_pending_since: { Args: { p_id: string }; Returns: string }
      answer_need_coresponder_invitation: {
        Args: { p_accept: boolean; p_responder_id: string }
        Returns: string
      }
      apply_company_site_reading: {
        Args: {
          p_company_id: string
          p_description?: string
          p_logo_url?: string
          p_topic_ids?: string[]
          p_url: string
        }
        Returns: string[]
      }
      apply_contribution_review: {
        Args: { p_contribution_id: string }
        Returns: Json
      }
      apply_ctg_demurrage: {
        Args: { _fade_rate?: number }
        Returns: {
          total_faded: number
          users_faded: number
        }[]
      }
      apply_guild_config_model: {
        Args: { _guild_id: string; _model: string }
        Returns: undefined
      }
      apply_monthly_demurrage: {
        Args: { _fade_rate?: number }
        Returns: {
          credits_total_faded: number
          credits_users_faded: number
          ctg_total_faded: number
          ctg_users_faded: number
          treasury_credited: number
        }[]
      }
      approve_quest_affiliation: {
        Args: { _affiliation_id: string }
        Returns: undefined
      }
      assign_structure_seat: {
        Args: { p_entity_subscription_id: string; p_user_id: string }
        Returns: Json
      }
      assign_territory_steward: {
        Args: { p_territory_id: string; p_user_id: string }
        Returns: string
      }
      assistant_can_propose: {
        Args: {
          p_guild_id: string
          p_kind: string
          p_quest_id: string
          p_uid: string
        }
        Returns: boolean
      }
      assistant_watch_active_limit: {
        Args: { p_user: string }
        Returns: number
      }
      attach_need_handler: {
        Args: {
          p_handler_id: string
          p_handler_type: string
          p_need_id: string
        }
        Returns: Json
      }
      backfill_quest_ctg_escrow: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      begin_company_site_reading: {
        Args: { p_company_id: string }
        Returns: Json
      }
      buy_plan_extra: {
        Args: { p_kind: string; p_request_id: string }
        Returns: Json
      }
      can_access_quest: { Args: { _quest_id: string }; Returns: boolean }
      can_access_quest_ref: { Args: { _ref: string }; Returns: boolean }
      can_decide_company_claim: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      can_decide_guild_claim: { Args: { p_guild_id: string }; Returns: boolean }
      can_decide_suggestion: {
        Args: { p_entity_id: string; p_entity_type: string; p_guild_id: string }
        Returns: boolean
      }
      can_edit_methodology: {
        Args: { p_methodology_id: string; p_user: string }
        Returns: boolean
      }
      can_manage_agent: {
        Args: { _agent_id: string; _user_id: string }
        Returns: boolean
      }
      can_manage_capability_owner: {
        Args: { _owner_id: string; _owner_type: string; _uid: string }
        Returns: boolean
      }
      can_manage_methodology_stewards: {
        Args: { p_methodology_id: string; p_user: string }
        Returns: boolean
      }
      can_manage_territory_stewards: {
        Args: { p_territory: string; p_user: string }
        Returns: boolean
      }
      can_mark_opportunity_done: {
        Args: { _quest_id: string; _uid: string }
        Returns: boolean
      }
      can_order_seats: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_guild_id: string
          p_user_id: string
        }
        Returns: string
      }
      can_pay_structure_plan: {
        Args: { p_entity_id: string; p_entity_type: string; p_user: string }
        Returns: boolean
      }
      can_read_quest_task: {
        Args: { _quest_id: string; _user_id: string; _visibility: string }
        Returns: boolean
      }
      can_view_quest: { Args: { _quest_id: string }; Returns: boolean }
      cancel_guild_role_request: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      cancel_quest_access_request: {
        Args: { p_quest_id: string }
        Returns: undefined
      }
      capability_has_public_evidence: {
        Args: { _evidence: Json }
        Returns: boolean
      }
      charge_guild_membership_coins: {
        Args: {
          p_amount: number
          p_guild_id: string
          p_guild_source: string
          p_tx_type: string
          p_user_id: string
          p_user_source: string
        }
        Returns: number
      }
      check_agent_billing: {
        Args: { _agent_id: string; _user_id: string }
        Returns: Json
      }
      choose_colleges: {
        Args: { p_company_id?: string; p_topic_ids: string[] }
        Returns: Json
      }
      claim_auto_guild: {
        Args: { p_guild_id: string; p_message?: string }
        Returns: undefined
      }
      claim_coin_withdrawal: {
        Args: { p_withdrawal_id: string }
        Returns: Json
      }
      claim_natural_scans: {
        Args: { p_limit?: number }
        Returns: {
          latitude: number
          longitude: number
          territory_id: string
        }[]
      }
      claim_xp_reward: {
        Args: { p_entity_id: string; p_kind: string }
        Returns: Json
      }
      cleanup_old_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      close_quest: {
        Args: { p_quest_id: string; p_remaining?: string }
        Returns: Json
      }
      coin_withdrawal_manual_check: {
        Args: { p_note: string; p_withdrawal_id: string }
        Returns: string
      }
      coin_withdrawal_notify: {
        Args: { p_sender: string; p_withdrawal_id: string }
        Returns: boolean
      }
      coin_withdrawal_release: {
        Args: { p_withdrawal_id: string }
        Returns: boolean
      }
      coins_eur_rate: { Args: Record<PropertyKey, never>; Returns: number }
      college_holder_shares: {
        Args: { p_company: string; p_user: string }
        Returns: number
      }
      college_holder_votes: {
        Args: { p_company: string; p_user: string }
        Returns: number
      }
      college_next_change_at: {
        Args: { p_company: string; p_user: string }
        Returns: string
      }
      college_sync_steward: {
        Args: { p_topic: string; p_user: string }
        Returns: undefined
      }
      comment_target_quest: {
        Args: { _target_id: string; _target_type: string }
        Returns: string
      }
      company_awaits_manager: {
        Args: { p_company_id: string }
        Returns: boolean
      }
      company_converted_to_guild: { Args: { _id: string }; Returns: string }
      company_has_money: { Args: { p_company_id: string }; Returns: boolean }
      company_holds_shares: { Args: { p_company: string }; Returns: boolean }
      company_merged_into: { Args: { _id: string }; Returns: string }
      company_money_ref: { Args: { _id: string }; Returns: string }
      company_ref_count: {
        Args: {
          _cond?: string
          _id: string
          _id_col: string
          _table: string
          _type_col: string
        }
        Returns: number
      }
      company_site_needs: { Args: { p_company_id: string }; Returns: Json }
      company_stewarded_by: {
        Args: { p_company_id: string; p_user_id: string }
        Returns: boolean
      }
      company_stewarded_by_me: {
        Args: { p_company_id: string }
        Returns: boolean
      }
      company_to_guild_blockers: { Args: { _id: string }; Returns: string[] }
      company_to_guild_creator: { Args: { _id: string }; Returns: string }
      company_to_guild_inventory: { Args: { _id: string }; Returns: Json }
      company_to_guild_move_refs: {
        Args: {
          _dedupe: string[]
          _from: string
          _id_col: string
          _table: string
          _to: string
          _type_col: string
        }
        Returns: number[]
      }
      company_to_guild_ref_key: {
        Args: { _id_col: string; _tbl: string }
        Returns: string
      }
      company_to_guild_ref_plan: {
        Args: Record<PropertyKey, never>
        Returns: {
          dedupe: string[]
          id_col: string
          tbl: string
          type_col: string
        }[]
      }
      complete_coin_withdrawal: {
        Args: { p_transfer_id: string; p_withdrawal_id: string }
        Returns: Json
      }
      compute_contribution_fmv: {
        Args: {
          p_cash_multiplier: number
          p_difficulty?: string
          p_fmv_input: Json
          p_guild_fmv_rate: number
          p_type: Database["public"]["Enums"]["contribution_type_enum"]
        }
        Returns: number
      }
      confirm_integrated_guild: {
        Args: { p_guild_id: string }
        Returns: boolean
      }
      confirm_sector_note: {
        Args: { p_owner_id: string; p_owner_type: string; p_topic_id: string }
        Returns: undefined
      }
      confirm_use_cases: { Args: { p_codes: string[] }; Returns: string[] }
      contract_amendment_contract_id: {
        Args: { _amendment_id: string }
        Returns: string
      }
      contract_amendment_quest_id: {
        Args: { _amendment_id: string }
        Returns: string
      }
      convert_methodology_quests: {
        Args: Record<PropertyKey, never>
        Returns: {
          methodology_id: string
          quest_id: string
          result: string
        }[]
      }
      cooperative_shareholder_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          holders: number
          share_class: string
        }[]
      }
      cooperative_vote_weight: { Args: { p_user: string }; Returns: number }
      course_outline: {
        Args: { p_course_id: string }
        Returns: {
          id: string
          is_preview: boolean
          position: number
          title: string
        }[]
      }
      create_actor_company: {
        Args: {
          p_distinct?: boolean
          p_draft: string
          p_guild?: string
          p_id?: string
          p_name: string
          p_website?: string
        }
        Returns: string
      }
      create_and_link_natural_system: {
        Args: {
          p_description?: string
          p_kingdom: Database["public"]["Enums"]["natural_system_kingdom"]
          p_linked_id?: string
          p_linked_type?: Database["public"]["Enums"]["ns_link_type"]
          p_location_text?: string
          p_name: string
          p_picture_url?: string
          p_source_url?: string
          p_system_type: Database["public"]["Enums"]["natural_system_type_v2"]
          p_tags?: string[]
          p_territory_id?: string
        }
        Returns: string
      }
      create_eco_quest_otg_edges: {
        Args: { _quest_id: string }
        Returns: undefined
      }
      create_entity_invitation: {
        Args: {
          p_days?: number
          p_entity_id: string
          p_entity_type: string
          p_user_id?: string
        }
        Returns: Json
      }
      create_join_entity: {
        Args: { p_confirm_new?: boolean; p_guild_id: string; p_new: Json }
        Returns: Json
      }
      create_methodology: {
        Args: {
          p_audiences?: string[]
          p_catalog_guild_id?: string
          p_cover_image_url?: string
          p_description?: string
          p_facets?: Json
          p_language?: string
          p_license?: string
          p_note?: string
          p_publisher_company_id?: string
          p_publisher_guild_id?: string
          p_steward_ids?: string[]
          p_summary?: string
          p_title: string
          p_topic_ids?: string[]
        }
        Returns: Json
      }
      create_variant: {
        Args: {
          p_language?: string
          p_parent_id: string
          p_publisher_company_id?: string
          p_publisher_guild_id?: string
          p_summary?: string
          p_title: string
        }
        Returns: Json
      }
      credit_coins_topup: {
        Args: {
          p_checkout_session_id: string
          p_coins: number
          p_eur: number
          p_user_id: string
        }
        Returns: Json
      }
      ctg_leaderboard: { Args: { p_limit?: number }; Returns: Json }
      decide_affiliation: {
        Args: { p_accept: boolean; p_id: string; p_reason?: string }
        Returns: undefined
      }
      decide_coin_withdrawal: {
        Args: { p_approve: boolean; p_note?: string; p_withdrawal_id: string }
        Returns: Json
      }
      decide_company_claim: {
        Args: { p_accept: boolean; p_id: string }
        Returns: undefined
      }
      decide_entity_edit: {
        Args: { p_accept: boolean; p_note?: string; p_suggestion_id: string }
        Returns: string
      }
      decide_entity_suggestion: {
        Args: { p_accept: boolean; p_id: string }
        Returns: undefined
      }
      decide_guild_claim: {
        Args: { p_accept: boolean; p_id: string }
        Returns: undefined
      }
      decide_guild_link: {
        Args: { p_action: string; p_link_id: string }
        Returns: undefined
      }
      decide_guild_quest_proposal: {
        Args: { p_action: string; p_note?: string; p_proposal_id: string }
        Returns: string
      }
      decide_guild_role_request: {
        Args: {
          p_approve: boolean
          p_expires_at?: string
          p_request_id: string
        }
        Returns: string
      }
      decide_join_application: {
        Args: {
          p_application_id: string
          p_approve: boolean
          p_entity_type: string
          p_note?: string
        }
        Returns: Json
      }
      decide_need_handler: {
        Args: { p_accept: boolean; p_handler_row_id: string }
        Returns: string
      }
      decide_quest_escrow_remainder: {
        Args: {
          p_choice: string
          p_quest_id: string
          p_recipients: Json
          p_request_id: string
        }
        Returns: Json
      }
      decide_quest_join: {
        Args: { p_accept: boolean; p_request_id: string }
        Returns: undefined
      }
      decide_quest_proposal: {
        Args: { p_actor?: string; p_decision: string; p_proposal_id: string }
        Returns: Json
      }
      decide_quest_return: {
        Args: { p_accept: boolean; p_id: string; p_seen?: string }
        Returns: undefined
      }
      decide_territory_stewardship: {
        Args: { p_approve: boolean; p_request_id: string }
        Returns: string
      }
      decision_poll_allows: {
        Args: { p_action: string; p_poll_id: string; p_user_id: string }
        Returns: boolean
      }
      decision_poll_manager: {
        Args: {
          p_audience: string
          p_guild_id: string
          p_role_ids: string[]
          p_user_id: string
        }
        Returns: boolean
      }
      decision_poll_quest_id: { Args: { _poll_id: string }; Returns: string }
      declare_entity_use: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_methodology_id: string
          p_note?: string
          p_uses?: boolean
        }
        Returns: undefined
      }
      declare_practice: {
        Args: { p_methodology_id: string; p_note?: string }
        Returns: string
      }
      decline_quest_access_request: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      deleted_entities: {
        Args: Record<PropertyKey, never>
        Returns: {
          deleted_at: string
          id: string
          kind: string
          name: string
        }[]
      }
      demo_feve_row_visible: {
        Args: { p_row_id: string; p_table_name: string }
        Returns: boolean
      }
      demo_feve_snapshot: { Args: Record<PropertyKey, never>; Returns: Json }
      demo_feve_upsert_membership: {
        Args: {
          p_id: string
          p_owner_id: string
          p_role: string
          p_table: string
          p_user_id: string
        }
        Returns: string
      }
      demo_feve_upsert_owned_row: {
        Args: { p_actor_user_id: string; p_table: string; p_values: Json }
        Returns: string
      }
      demo_feve_upsert_post: {
        Args: {
          p_author_user_id: string
          p_content: string
          p_context_id: string
          p_context_type: string
          p_id: string
          p_posted_as_label: string
          p_visibility: string
        }
        Returns: string
      }
      designate_college_member: {
        Args: { p_company_id: string; p_user_id: string }
        Returns: undefined
      }
      detach_need_handler: { Args: { p_need_id: string }; Returns: boolean }
      detach_variant: { Args: { p_methodology_id: string }; Returns: undefined }
      distribute_commons_pulse: {
        Args: { p_triggered_by?: string }
        Returns: Json
      }
      distribute_eco_quest_rewards: {
        Args: { _quest_id: string }
        Returns: undefined
      }
      distribute_health_improvement_biopoints: {
        Args: Record<PropertyKey, never>
        Returns: {
          improvement: number
          recipients: number
          system_name: string
          total_distributed: number
        }[]
      }
      distribute_quest_escrow: {
        Args: {
          p_currency: string
          p_mode: string
          p_quest_id: string
          p_recipients: Json
          p_request_id: string
        }
        Returns: Json
      }
      emit_ctg_for_contribution: {
        Args: {
          p_contribution_type: string
          p_note?: string
          p_related_entity_id?: string
          p_related_entity_type?: string
          p_user_id: string
        }
        Returns: Json
      }
      end_affiliation: {
        Args: { p_id: string; p_reason?: string }
        Returns: undefined
      }
      end_company_stewardship: {
        Args: { p_company_id: string; p_new_lead: string }
        Returns: undefined
      }
      end_guild_stewardship: {
        Args: { p_guild_id: string; p_new_lead: string }
        Returns: undefined
      }
      end_plan_subscription: {
        Args: { p_stripe_subscription_id: string }
        Returns: Json
      }
      ensure_capability_service: {
        Args: { _capability_id: string }
        Returns: string
      }
      ensure_guild_default_roles: {
        Args: { _guild_id: string }
        Returns: undefined
      }
      ensure_person_formats: { Args: { _user_id: string }; Returns: undefined }
      entity_admin_of: {
        Args: { p_entity_id: string; p_entity_type: string; p_user: string }
        Returns: boolean
      }
      entity_awaiting_claim: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: boolean
      }
      entity_edit_can_decide: {
        Args: { p_id: string; p_type: string; p_uid: string }
        Returns: boolean
      }
      entity_edit_close: {
        Args: { p_accept: boolean; p_note?: string; p_suggestion_id: string }
        Returns: string
      }
      entity_edit_fields: { Args: { p_type: string }; Returns: string[] }
      entity_edit_link: {
        Args: { p_id: string; p_type: string }
        Returns: string
      }
      entity_edit_problem: {
        Args: { p_changes: Json; p_type: string }
        Returns: string
      }
      entity_edit_recipients: {
        Args: { p_id: string; p_type: string }
        Returns: string[]
      }
      entity_edit_table: { Args: { p_type: string }; Returns: string }
      entity_has_seats: {
        Args: { p_entity_id: string; p_entity_type: string; p_guild_id: string }
        Returns: boolean
      }
      entity_invitation_hash: { Args: { p_token: string }; Returns: string }
      entity_join_add_member: {
        Args: { p_id: string; p_type: string; p_user: string }
        Returns: undefined
      }
      entity_join_admin: {
        Args: { p_id: string; p_type: string; p_user: string }
        Returns: boolean
      }
      entity_kind: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: string
      }
      entity_member_methodologies: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: {
          avatar_url: string
          methodology_id: string
          name: string
          slug: string
          status: string
          title: string
          user_id: string
        }[]
      }
      entity_member_of: {
        Args: { p_entity_id: string; p_entity_type: string; p_user: string }
        Returns: boolean
      }
      entity_missing: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: {
          kind: boolean
          territory: boolean
        }[]
      }
      entity_referent: {
        Args: { p_entity_id: string; p_entity_type: string; p_guild_id: string }
        Returns: string
      }
      entity_requests: {
        Args: { p_guild_id: string }
        Returns: {
          created_at: string
          entity_id: string
          entity_name: string
          entity_type: string
          id: string
          kind: string
          org_kind: string
          person: string
          territory_name: string
        }[]
      }
      exchange_ctg_to_credits: {
        Args: { p_ctg_amount: number; p_user_id: string }
        Returns: Json
      }
      expire_lapsed_plan_subscriptions: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      explore_needs: {
        Args: {
          p_category?: string
          p_limit?: number
          p_offset?: number
          p_query?: string
          p_scope?: string
          p_territory_id?: string
        }
        Returns: {
          category: string
          created_at: string
          description: string
          guild_id: string
          guild_logo: string
          guild_name: string
          is_mine: boolean
          match_label: string
          match_owner_name: string
          match_owner_type: string
          match_score: number
          my_proposal_pending: boolean
          need_id: string
          owner_id: string
          owner_name: string
          quest_cover: string
          quest_id: string
          quest_title: string
          status: string
          territory_names: string[]
          title: string
          total_count: number
        }[]
      }
      explore_needs_before_demo_feve: {
        Args: {
          p_category?: string
          p_limit?: number
          p_offset?: number
          p_query?: string
          p_scope?: string
          p_territory_id?: string
        }
        Returns: {
          category: string
          created_at: string
          description: string
          guild_id: string
          guild_logo: string
          guild_name: string
          is_mine: boolean
          match_label: string
          match_owner_name: string
          match_owner_type: string
          match_score: number
          my_proposal_pending: boolean
          need_id: string
          owner_id: string
          owner_name: string
          quest_cover: string
          quest_id: string
          quest_title: string
          status: string
          territory_names: string[]
          title: string
          total_count: number
        }[]
      }
      explore_needs_filter_options: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          kind: string
          label: string
          need_count: number
        }[]
      }
      explore_needs_filtered: {
        Args: {
          p_capability_id?: string
          p_category?: string
          p_guild_id?: string
          p_limit?: number
          p_offset?: number
          p_query?: string
          p_scope?: string
          p_territory_id?: string
          p_topic_id?: string
        }
        Returns: {
          category: string
          created_at: string
          description: string
          guild_id: string
          guild_logo: string
          guild_name: string
          is_mine: boolean
          match_label: string
          match_owner_name: string
          match_owner_type: string
          match_score: number
          my_proposal_pending: boolean
          need_id: string
          owner_id: string
          owner_name: string
          quest_cover: string
          quest_id: string
          quest_title: string
          status: string
          territory_names: string[]
          title: string
          total_count: number
        }[]
      }
      explore_needs_territories: {
        Args: Record<PropertyKey, never>
        Returns: {
          level: string
          name: string
          need_count: number
          territory_id: string
        }[]
      }
      explore_open_needs: {
        Args: {
          p_category?: string
          p_limit?: number
          p_offset?: number
          p_query?: string
          p_scope?: string
          p_territory_id?: string
        }
        Returns: {
          bearer_id: string
          bearer_logo: string
          bearer_name: string
          bearer_type: string
          category: string
          contract_type: string
          created_at: string
          description: string
          guild_id: string
          guild_logo: string
          guild_name: string
          is_mine: boolean
          location_text: string
          match_label: string
          match_owner_name: string
          match_owner_type: string
          match_score: number
          my_proposal_pending: boolean
          need_id: string
          need_kind: string
          owner_id: string
          owner_name: string
          quest_id: string
          quest_title: string
          remote_policy: string
          territory_names: string[]
          title: string
          total_count: number
        }[]
      }
      explore_open_needs_territories: {
        Args: Record<PropertyKey, never>
        Returns: {
          level: string
          name: string
          need_count: number
          territory_id: string
        }[]
      }
      external_quest_access: {
        Args: { p_guild_id: string; p_source: string; p_user_id: string }
        Returns: {
          accorde_le: string
          accorde_par: string
          expire_le: string
          niveau: string
          quest_id: string
        }[]
      }
      fail_coin_withdrawal: {
        Args: { p_note?: string; p_withdrawal_id: string }
        Returns: Json
      }
      fail_natural_scan: {
        Args: { p_error: string; p_territory: string }
        Returns: undefined
      }
      feed_post_allows: {
        Args: { p_action?: string; p_post_id: string; p_user_id: string }
        Returns: boolean
      }
      feed_post_readable: {
        Args: {
          p_context_id: string
          p_context_type: string
          p_room_id: string
          p_user_id: string
          p_visibility: string
        }
        Returns: boolean
      }
      fil_activity_target: {
        Args: {
          p_action: string
          p_actor: string
          p_id: string
          p_meta: Json
          p_type: string
        }
        Returns: {
          excerpt: string
          parent_id: string
          place_id: string
          place_name: string
          place_type: string
          target_id: string
          target_name: string
          target_type: string
        }[]
      }
      fil_before: {
        Args: {
          p_at: string
          p_before: string
          p_before_key: string
          p_key: string
        }
        Returns: boolean
      }
      fil_entity_tagged: {
        Args: {
          p_id: string
          p_territories: string[]
          p_topics: string[]
          p_type: string
        }
        Returns: boolean
      }
      fil_place: {
        Args: { p_id: string; p_type: string }
        Returns: {
          place_id: string
          place_name: string
          place_type: string
        }[]
      }
      fil_search_ok: {
        Args: { p_actor: string; p_pattern: string; p_text: string }
        Returns: boolean
      }
      fil_stream: {
        Args: {
          p_before?: string
          p_before_key?: string
          p_kinds?: string[]
          p_limit?: number
          p_media?: string
          p_scope?: string
          p_search?: string
          p_source?: string
          p_territory_ids?: string[]
          p_topic_ids?: string[]
        }
        Returns: {
          action: string
          actor_avatar: string
          actor_id: string
          actor_name: string
          created_at: string
          excerpt: string
          image_url: string
          item_id: string
          item_key: string
          kind: string
          parent_id: string
          place_id: string
          place_name: string
          place_type: string
          target_id: string
          target_name: string
          target_type: string
          title: string
        }[]
      }
      fil_uuid: { Args: { p_value: string }; Returns: string }
      fill_entity: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_kind: string
          p_territory_id: string
        }
        Returns: undefined
      }
      find_direct_conversation: {
        Args: { other_user_id: string }
        Returns: string
      }
      find_integration_actor_matches: {
        Args: { p_names: string[] }
        Returns: {
          entity_type: string
          i_am_admin: boolean
          id: string
          idx: number
          name: string
        }[]
      }
      find_integration_matches: {
        Args: { p_name: string; p_website?: string }
        Returns: {
          claimable: boolean
          i_am_admin: boolean
          id: string
          name: string
          same: boolean
          town: string
          website_url: string
        }[]
      }
      find_integration_project_matches: {
        Args: { p_titles: string[] }
        Returns: {
          i_am_admin: boolean
          id: string
          idx: number
          kind: string
          name: string
          status: string
        }[]
      }
      find_manual_place: {
        Args: { p_name: string; p_territory_id: string; p_website: string }
        Returns: string
      }
      finish_integration: {
        Args: { p_created: Json; p_draft_id: string; p_guild_id: string }
        Returns: string
      }
      finish_integration_org: {
        Args: { p_company_id: string; p_created: Json; p_draft_id: string }
        Returns: string
      }
      fund_quest_credits: {
        Args: {
          p_amount: number
          p_campaign_id: string
          p_quest_id: string
          p_request_id: string
        }
        Returns: Json
      }
      fund_quest_escrow: {
        Args: {
          p_amount: number
          p_currency: string
          p_quest_id: string
          p_request_id: string
        }
        Returns: Json
      }
      get_co_occurring_natural_systems: {
        Args: { p_natural_system_id: string }
        Returns: {
          health_index: number
          id: string
          kingdom: string
          name: string
          picture_url: string
          shared_links_count: number
          system_type: string
        }[]
      }
      get_conversation_participants: {
        Args: { conv_ids: string[] }
        Returns: {
          conversation_id: string
          id: string
          joined_at: string
          last_read_at: string
          user_id: string
        }[]
      }
      get_eco_config: { Args: Record<PropertyKey, never>; Returns: Json }
      get_latest_indicator: {
        Args: { p_indicator?: string; p_natural_system_id: string }
        Returns: {
          computed_at: string
          indicator: string
          value: number
        }[]
      }
      get_linked_natural_systems: {
        Args: {
          p_linked_id: string
          p_linked_type: Database["public"]["Enums"]["ns_link_type"]
        }
        Returns: {
          created_at: string
          description: string
          health_index: number
          id: string
          kingdom: string
          link_created_at: string
          linked_via: string
          location_text: string
          name: string
          picture_url: string
          regenerative_potential: number
          resilience_index: number
          source_url: string
          system_type: string
          tags: string[]
          territory_id: string
          updated_at: string
        }[]
      }
      get_linked_natural_systems_with_codeps: {
        Args: { p_linked_id: string; p_linked_type: string }
        Returns: {
          codep_source: string
          created_at: string
          description: string
          health_index: number
          id: string
          kingdom: string
          link_created_at: string
          linked_via: string
          location_text: string
          name: string
          picture_url: string
          regenerative_potential: number
          resilience_index: number
          source_url: string
          system_type: string
          tags: string[]
          territory_id: string
          updated_at: string
        }[]
      }
      get_my_bookings: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount: number
          call_url: string
          company_id: string
          created_at: string
          currency: string
          end_date_time: string
          id: string
          is_deleted: boolean
          notes: string
          payment_status: string
          provider_guild_id: string
          provider_user_id: string
          requested_date_time: string
          requester_id: string
          service_id: string
          start_date_time: string
          status: string
          updated_at: string
        }[]
      }
      get_my_calendar_connections: {
        Args: Record<PropertyKey, never>
        Returns: {
          calendar_id: string
          created_at: string
          id: string
          last_synced_at: string
          provider: string
          sync_enabled: boolean
          sync_error: string
          token_expires_at: string
          updated_at: string
          user_id: string
        }[]
      }
      get_opportunities: {
        Args: { p_guild_id?: string; p_limit?: number; p_scope?: string }
        Returns: {
          can_mark_done: boolean
          capability_id: string
          capability_label: string
          capability_service_title: string
          capability_service_url: string
          capability_status: string
          direction: string
          done: boolean
          helper_avatar: string
          helper_id: string
          helper_name: string
          helper_type: string
          match_id: string
          my_verdict: string
          need_category: string
          need_kind: string
          need_label: string
          outcome_id: string
          quest_id: string
          quest_title: string
          reason_en: string
          reason_fr: string
          request_sent: boolean
          score: number
          territory_ids: string[]
          territory_names: string[]
          topic_ids: string[]
          trust_given: boolean
          updated_at: string
        }[]
      }
      get_opportunities_before_demo_feve: {
        Args: { p_guild_id?: string; p_limit?: number; p_scope?: string }
        Returns: {
          can_mark_done: boolean
          capability_id: string
          capability_label: string
          capability_service_title: string
          capability_service_url: string
          capability_status: string
          direction: string
          done: boolean
          helper_avatar: string
          helper_id: string
          helper_name: string
          helper_type: string
          match_id: string
          my_verdict: string
          need_category: string
          need_kind: string
          need_label: string
          outcome_id: string
          quest_id: string
          quest_title: string
          reason_en: string
          reason_fr: string
          request_sent: boolean
          score: number
          territory_ids: string[]
          territory_names: string[]
          topic_ids: string[]
          trust_given: boolean
          updated_at: string
        }[]
      }
      get_opportunity_map: {
        Args: { p_scope?: string }
        Returns: {
          direction: string
          helper_id: string
          helper_latitude: number
          helper_longitude: number
          helper_name: string
          helper_territory_name: string
          helper_type: string
          match_id: string
          need_label: string
          quest_id: string
          quest_latitude: number
          quest_longitude: number
          quest_territory_name: string
          quest_title: string
          reason_en: string
          reason_fr: string
          score: number
        }[]
      }
      get_profile_emails: {
        Args: { _user_ids: string[] }
        Returns: {
          email: string
          user_id: string
        }[]
      }
      get_provider_busy_slots: {
        Args: { _provider_id: string }
        Returns: {
          end_at: string
          start_at: string
        }[]
      }
      get_recent_data_points: {
        Args: {
          p_limit?: number
          p_metric?: string
          p_natural_system_id: string
          p_since?: string
        }
        Returns: {
          id: string
          metric: string
          recorded_at: string
          source: string
          unit: string
          value: number
        }[]
      }
      get_territory_ancestors: {
        Args: { p_id: string }
        Returns: {
          depth: number
          id: string
          level: string
          name: string
          slug: string
        }[]
      }
      get_territory_living_dashboard: {
        Args: { p_territory_id: string }
        Returns: Json
      }
      get_territory_natural_systems: {
        Args: { p_territory_id: string }
        Returns: {
          created_at: string
          description: string
          health_index: number
          id: string
          kingdom: string
          location_text: string
          name: string
          picture_url: string
          regenerative_potential: number
          resilience_index: number
          source_url: string
          system_type: string
          tags: string[]
        }[]
      }
      get_territory_otg_graph: {
        Args: { p_max_nodes?: number; p_territory_id: string }
        Returns: Json
      }
      get_territory_otg_stewards: {
        Args: { p_limit?: number; p_territory_id: string }
        Returns: {
          edge_count: number
          node_avatar: string
          node_id: string
          node_name: string
          node_type: string
          tags: string[]
          total_weight: number
        }[]
      }
      get_territory_stewards: {
        Args: { p_limit?: number; p_territory_id: string }
        Returns: {
          created_at: string
          edge_type: string
          from_id: string
          from_type: string
          status: string
          tags: string[]
          weight: number
        }[]
      }
      get_user_ctg_in_escrow: { Args: { p_user_id: string }; Returns: number }
      get_user_ctg_summary: { Args: { p_user_id: string }; Returns: Json }
      get_user_id_by_email: {
        Args: { lookup_email: string }
        Returns: {
          id: string
        }[]
      }
      governance_weight_of: { Args: { p_user: string }; Returns: number }
      grant_quest_access: {
        Args: {
          p_expires_at?: string
          p_note?: string
          p_quest_id: string
          p_user_id: string
        }
        Returns: string
      }
      grant_user_credits: {
        Args: {
          _amount: number
          _related_entity_id?: string
          _related_entity_type?: string
          _source?: string
          _target_user_id: string
          _type: string
        }
        Returns: undefined
      }
      grant_user_xp: {
        Args: {
          _amount: number
          _related_entity_id?: string
          _related_entity_type?: string
          _target_user_id: string
          _territory_id?: string
          _topic_id?: string
          _type: string
        }
        Returns: undefined
      }
      group_capabilities: {
        Args: {
          p_description?: string
          p_domain?: string
          p_ids: string[]
          p_label?: string
          p_lang?: string
        }
        Returns: string
      }
      guild_accepts_entity: {
        Args: { p_entity_id: string; p_entity_type: string; p_guild_id: string }
        Returns: boolean
      }
      guild_action_allows: {
        Args: { _action: string; _guild_id: string; _user_id: string }
        Returns: boolean
      }
      guild_action_min_level: {
        Args: { _action: string; _guild_id: string }
        Returns: number
      }
      guild_activity: {
        Args: {
          p_cap?: number
          p_guild_id: string
          p_since: string
          p_until?: string
        }
        Returns: Json
      }
      guild_activity_base: {
        Args: {
          p_cap?: number
          p_guild_id: string
          p_since: string
          p_until?: string
        }
        Returns: Json
      }
      guild_adherent_ids: { Args: { p_guild_id: string }; Returns: string[] }
      guild_admin_decides_affiliation: {
        Args: { p_id: string; p_user_id: string }
        Returns: boolean
      }
      guild_audience_allows: {
        Args: {
          p_audience: string
          p_guild_id: string
          p_role_ids: string[]
          p_user_id: string
        }
        Returns: boolean
      }
      guild_capabilities_to_confirm: {
        Args: { p_guild_id: string }
        Returns: {
          capability_id: string
          opportunity_count: number
        }[]
      }
      guild_dues_in_order: {
        Args: { _guild_id: string; _user_id: string }
        Returns: boolean
      }
      guild_held_for_pi: { Args: { p_guild_id: string }; Returns: boolean }
      guild_inbox_readers: { Args: { p_guild_id: string }; Returns: string[] }
      guild_leave_apply: {
        Args: { p_guild: string; p_user: string }
        Returns: Json
      }
      guild_leave_subscriptions: {
        Args: { p_guild: string; p_user: string }
        Returns: {
          payer_user_id: string
          stripe_subscription_id: string
        }[]
      }
      guild_member_counts: {
        Args: { p_guild_ids: string[] }
        Returns: {
          guild_id: string
          member_count: number
        }[]
      }
      guild_member_level: {
        Args: { _guild_id: string; _user_id: string }
        Returns: number
      }
      guild_member_org_people: {
        Args: { p_guild_id: string }
        Returns: {
          entity_id: string
          entity_type: string
          user_id: string
        }[]
      }
      guild_member_organisation: {
        Args: { p_entity_id: string; p_guild_id: string }
        Returns: Json
      }
      guild_member_organisations: {
        Args: { p_guild_id: string }
        Returns: {
          categorie: Json
          description: string
          entity_id: string
          entity_type: string
          logo_url: string
          membres: number
          nom: string
        }[]
      }
      guild_member_places: {
        Args: { p_guild_id: string }
        Returns: {
          categorie: Json
          entity_id: string
          entity_type: string
          nom: string
          territoire: Json
        }[]
      }
      guild_member_sectors: {
        Args: { p_guild_id: string }
        Returns: {
          people: number
          topic_id: string
        }[]
      }
      guild_members_ctg_total: { Args: { p_guild_id: string }; Returns: number }
      guild_members_only_allows: {
        Args: { _guild_id: string; _kind: string; _user_id: string }
        Returns: boolean
      }
      guild_membership_overview: { Args: { p_guild_id: string }; Returns: Json }
      guild_network: {
        Args: { _guild_id: string }
        Returns: {
          awaiting_claim: boolean
          entity_id: string
          entity_type: string
          kind: string
          link_status: string
          logo_url: string
          name: string
          quest_id: string
          quest_title: string
          relation: string
          section: string
          via: string
        }[]
      }
      guild_plan_is_active: {
        Args: { _end: string; _status: string }
        Returns: boolean
      }
      guild_stewarded_by: {
        Args: { p_guild_id: string; p_user_id: string }
        Returns: boolean
      }
      guild_stewarded_by_me: { Args: { p_guild_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      home_pending_actions: {
        Args: Record<PropertyKey, never>
        Returns: {
          context_id: string
          context_name: string
          context_type: string
          first_id: string
          kind: string
          total: number
        }[]
      }
      i_can_order_for: {
        Args: { p_entity_id: string; p_entity_type: string; p_guild_id: string }
        Returns: boolean
      }
      import_methodology_card: {
        Args: {
          p_audiences?: string[]
          p_cover_image_url?: string
          p_description_i18n?: Json
          p_facets?: Json
          p_license?: string
          p_methodology_id?: string
          p_note?: string
          p_publisher_company_id?: string
          p_publisher_guild_id?: string
          p_source_language: string
          p_summary_i18n?: Json
          p_title_i18n: Json
          p_topic_ids?: string[]
          p_user: string
        }
        Returns: Json
      }
      inspiration_engine_signals: {
        Args: Record<PropertyKey, never>
        Returns: {
          label: string
          quest_id: string
          reason: string
          strength: number
        }[]
      }
      integration_record_origins: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["integration_records"]["Row"],
            Database["public"]["Tables"]["integration_records"]["ComputedFields"]
          >
        }
        Returns: {
          awaiting: boolean
          entity_id: string
          entity_type: string
        }[]
      }
      integration_uuid: { Args: { p: string }; Returns: string }
      invite_need_coresponder: {
        Args: { p_proposal_id: string; p_user_id: string }
        Returns: string
      }
      invite_territory_steward: {
        Args: { p_territory_id: string; p_user_id: string }
        Returns: string
      }
      is_company_admin: {
        Args: { _company_id: string; _user_id: string }
        Returns: boolean
      }
      is_contract_signatory: {
        Args: { _contract_id: string; _uid: string }
        Returns: boolean
      }
      is_cooperative_member: { Args: { p_user: string }; Returns: boolean }
      is_demo_feve_viewer: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_direct_guild_admin: {
        Args: { _guild_id: string; _user_id: string }
        Returns: boolean
      }
      is_guild_admin: {
        Args: { _guild_id: string; _user_id: string }
        Returns: boolean
      }
      is_guild_inbox: { Args: { p_conversation_id: string }; Returns: boolean }
      is_guild_level_n3: {
        Args: { _guild_id: string; _user_id: string }
        Returns: boolean
      }
      is_guild_member_in_good_standing: {
        Args: { _guild_id: string; _user_id: string }
        Returns: boolean
      }
      is_my_entity: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: boolean
      }
      is_need_response_conversation: {
        Args: { p_conversation_id: string }
        Returns: boolean
      }
      is_platform_superadmin: { Args: { _user_id: string }; Returns: boolean }
      is_pod_host: {
        Args: { _pod_id: string; _user_id: string }
        Returns: boolean
      }
      is_quest_admin: {
        Args: { _quest_id: string; _user_id: string }
        Returns: boolean
      }
      is_quest_circle_member: {
        Args: { _guild_id: string; _quest_id: string; _user_id: string }
        Returns: boolean
      }
      is_quest_holder: {
        Args: { _quest_id: string; _uid: string }
        Returns: boolean
      }
      is_quest_manager: {
        Args: { _quest_id: string; _uid: string }
        Returns: boolean
      }
      is_quest_member: {
        Args: { _quest_id: string; _uid: string }
        Returns: boolean
      }
      is_territory_steward: {
        Args: { p_territory: string; p_user: string }
        Returns: boolean
      }
      jitsi_room_url: { Args: Record<PropertyKey, never>; Returns: string }
      join_entity: {
        Args: {
          p_answers?: Json
          p_entity_id: string
          p_entity_type: string
          p_invite_token?: string
        }
        Returns: Json
      }
      join_quest: {
        Args: {
          p_cadre_version: number
          p_intention: string
          p_quest_id: string
        }
        Returns: Json
      }
      leave_guild: { Args: { p_guild_id: string }; Returns: Json }
      leave_guild_server: {
        Args: { p_guild_id: string; p_user_id: string }
        Returns: Json
      }
      leave_quest_task: { Args: { p_subtask_id: string }; Returns: Json }
      lieu_need_quests: {
        Args: { p_guild_id: string; p_text?: string }
        Returns: {
          id: string
          last_activity: string
          score: number
          title: string
        }[]
      }
      link_dossier_actor: {
        Args: { p_entity_id: string; p_entity_type: string; p_guild_id: string }
        Returns: string
      }
      link_natural_system: {
        Args: {
          p_linked_id: string
          p_linked_type: Database["public"]["Enums"]["ns_link_type"]
          p_natural_system_id: string
        }
        Returns: undefined
      }
      log_compensation_distribution: {
        Args: { p_quest_id: string }
        Returns: Json
      }
      log_contributor_exit: { Args: { p_exit_id: string }; Returns: Json }
      log_quest_funded: { Args: { p_funding_id: string }; Returns: Json }
      log_task_hours: {
        Args: { p_hours: number; p_note?: string; p_subtask_id: string }
        Returns: string
      }
      manages_entity_orders: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_guild_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      manages_seat: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_guild_id: string
          p_payer_user_id: string
        }
        Returns: boolean
      }
      map_territory_to_eco_region: {
        Args: { p_territory_id: string }
        Returns: {
          eco_region_code: string
          eco_region_name: string
          eco_region_scheme: string
        }[]
      }
      mark_coin_withdrawal_failed: {
        Args: { p_note: string; p_withdrawal_id: string }
        Returns: Json
      }
      mark_coin_withdrawal_paid: {
        Args: {
          p_note: string
          p_transfer_id?: string
          p_withdrawal_id: string
        }
        Returns: Json
      }
      mark_need_contribution_delivered: {
        Args: { p_proposal_id: string }
        Returns: undefined
      }
      mark_opportunity_done: {
        Args: { p_match_id: string; p_note?: string }
        Returns: string
      }
      mark_quest_need_met: {
        Args: { p_need_id: string; p_proposal_id?: string }
        Returns: undefined
      }
      match_capabilities: {
        Args: { p_count?: number; p_embedding: string }
        Returns: {
          category: string
          confidence: number
          description: string
          evidence: Json
          id: string
          label: string
          owner_id: string
          owner_type: string
          similarity: number
          status: string
        }[]
      }
      match_capabilities_before_demo_feve: {
        Args: { p_count?: number; p_embedding: string }
        Returns: {
          category: string
          confidence: number
          description: string
          evidence: Json
          id: string
          label: string
          owner_id: string
          owner_type: string
          similarity: number
          status: string
        }[]
      }
      match_capabilities_for_need: {
        Args: { p_count?: number; p_need_id: string }
        Returns: {
          category: string
          confidence: number
          description: string
          evidence: Json
          id: string
          label: string
          owner_id: string
          owner_type: string
          similarity: number
          status: string
        }[]
      }
      match_guild_agent_documents: {
        Args: {
          p_agent_id: string
          p_match_count?: number
          p_query_embedding: string
        }
        Returns: {
          content: string
          id: string
          metadata: Json
          similarity: number
          source_id: string
          title: string
        }[]
      }
      match_search_index: {
        Args: {
          p_allowed_keys?: string[]
          p_authenticated?: boolean
          p_match_count?: number
          p_query_embedding: string
          p_types?: string[]
        }
        Returns: {
          body: string
          entity_id: string
          entity_type: string
          similarity: number
          territories: string[]
          title: string
          topics: string[]
          url: string
        }[]
      }
      match_territory_with_datasets: {
        Args: { p_territory_id: string }
        Returns: {
          dataset_granularity: string
          dataset_id: string
          dataset_source: string
          dataset_title: string
          match_level: string
          matched_at_granularity: string
        }[]
      }
      member_seat_profile: {
        Args: { p_guild_id: string; p_user_id: string }
        Returns: Json
      }
      merge_capabilities: {
        Args: { p_keep: string; p_merge: string[] }
        Returns: number
      }
      merge_company_move_refs: {
        Args: {
          _dedupe: string[]
          _from: string
          _id_col: string
          _on_conflict: string
          _table: string
          _to: string
          _type_col: string
        }
        Returns: number[]
      }
      merge_company_repoint_children: {
        Args: { _from: string; _parent: unknown; _to: string }
        Returns: number
      }
      message_guild: {
        Args: { p_body: string; p_guild_id: string }
        Returns: string
      }
      methodology_actor_name: { Args: { p_user: string }; Returns: string }
      methodology_add_steward: {
        Args: { p_by: string; p_methodology_id: string; p_user: string }
        Returns: boolean
      }
      methodology_apply_card: {
        Args: {
          p_audiences: string[]
          p_cover_image_url: string
          p_description: string
          p_facets: Json
          p_id: string
          p_license: string
          p_note: string
          p_summary: string
          p_title: string
          p_topic_ids: string[]
          p_user: string
        }
        Returns: number
      }
      methodology_apply_card_i18n: {
        Args: {
          p_audiences: string[]
          p_cover_image_url: string
          p_description_i18n: Json
          p_facets: Json
          p_id: string
          p_languages: string[]
          p_license: string
          p_note: string
          p_summary_i18n: Json
          p_title_i18n: Json
          p_topic_ids: string[]
          p_user: string
        }
        Returns: number
      }
      methodology_check_catalog: {
        Args: {
          p_from: string
          p_methodology_id: string
          p_to: string
          p_user: string
        }
        Returns: undefined
      }
      methodology_is_platform_admin: {
        Args: { p_user: string }
        Returns: boolean
      }
      methodology_quest_converted: {
        Args: { p_quest_id: string }
        Returns: boolean
      }
      methodology_quests: {
        Args: { p_limit?: number }
        Returns: {
          access_mode: string
          cover_image_url: string
          created_at: string
          description: string
          guild_id: string
          guild_name: string
          id: string
          status: string
          title: string
        }[]
      }
      methodology_slugify: { Args: { p: string }; Returns: string }
      methodology_unique_slug: { Args: { p_title: string }; Returns: string }
      my_active_quests: {
        Args: Record<PropertyKey, never>
        Returns: {
          activity_30d: number
          guild_id: string
          guild_name: string
          last_activity_at: string
          last_update_at: string
          last_update_title: string
          last_viewed_at: string
          my_level: string
          my_open_tasks: number
          next_task_due: string
          next_task_title: string
          open_needs: number
          quest_created_at: string
          quest_id: string
          status: string
          title: string
        }[]
      }
      my_activity_history: {
        Args: { p_limit?: number }
        Returns: {
          action_type: string
          created_at: string
          id: string
          metadata: Json
          target_id: string
          target_name: string
          target_type: string
        }[]
      }
      my_assistant_actor_matches: {
        Args: Record<PropertyKey, never>
        Returns: {
          can_add: boolean
          entity_id: string
          entity_type: string
          name: string
          proposal_id: string
        }[]
      }
      my_college_seats: { Args: Record<PropertyKey, never>; Returns: Json }
      my_conversation_summaries: {
        Args: Record<PropertyKey, never>
        Returns: {
          conversation_id: string
          last_content: string
          last_created_at: string
          last_sender_id: string
          unread_count: number
        }[]
      }
      my_guild_action_rights: { Args: { p_guild_id: string }; Returns: Json }
      my_guilds_activity: {
        Args: { p_days?: number }
        Returns: {
          guild_id: string
          last_activity_at: string
          last_post: string
          last_post_at: string
          last_quest_id: string
          last_quest_title: string
          logo_url: string
          name: string
          new_members: number
          new_quests: number
          posts: number
        }[]
      }
      my_home_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          active_services: number
          admin_companies: number
          admin_guilds: number
          intent: string
          leads_quests: number
          stewarded_territories: number
        }[]
      }
      my_inspirations: {
        Args: { p_limit?: number }
        Returns: {
          description: string
          guild_name: string
          id: string
          kind: string
          last_active: string
          name: string
          picture: string
          reasons: Json
          score: number
        }[]
      }
      my_journeys: {
        Args: Record<PropertyKey, never>
        Returns: {
          context_id: string
          context_name: string
          context_type: string
          journey: string
          ref_id: string
          ref_name: string
          started_at: string
          steps: Json
        }[]
      }
      my_need_suggestions: {
        Args: Record<PropertyKey, never>
        Returns: {
          category: string
          created_at: string
          id: string
          kind: string
          label: string
          priority: number
          quest_id: string
          reason: string
        }[]
      }
      my_occupied_seats: {
        Args: { p_guild_id: string }
        Returns: {
          destination: string
          entity_id: string
          entity_name: string
          entity_type: string
          id: string
          payer_name: string
          valid_until: string
        }[]
      }
      my_onboarding_intent: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      my_plan_usage: { Args: Record<PropertyKey, never>; Returns: Json }
      my_platform_commission: {
        Args: { p_amount_cents: number; p_currency?: string }
        Returns: Json
      }
      my_profile_balances: { Args: Record<PropertyKey, never>; Returns: Json }
      my_quest_access: { Args: { p_quest_id: string }; Returns: Json }
      my_quest_access_levels: {
        Args: { p_quest_ids: string[] }
        Returns: {
          level: string
          quest_id: string
        }[]
      }
      my_seat_tokens: {
        Args: { p_guild_id: string }
        Returns: {
          code: string
          destination: string
          id: string
          payer_id: string
          payer_name: string
          used: boolean
        }[]
      }
      my_stewardable_companies: {
        Args: Record<PropertyKey, never>
        Returns: {
          claimable_elsewhere: boolean
          company_id: string
          created_at: string
          logo_url: string
          members: number
          name: string
          open_needs: number
          paid: boolean
          pending_claims: number
          quests: number
          stewarded: boolean
        }[]
      }
      my_stewardable_guilds: {
        Args: Record<PropertyKey, never>
        Returns: {
          claimable_elsewhere: boolean
          created_at: string
          guild_id: string
          logo_url: string
          members: number
          name: string
          open_needs: number
          paid: boolean
          pending_claims: number
          quests: number
          stewarded: boolean
        }[]
      }
      my_structure_payers: {
        Args: Record<PropertyKey, never>
        Returns: {
          billing_interval: string
          entity_id: string
          entity_type: string
          holds_shares: boolean
          member_discount: boolean
          name: string
          seats: number
          seats_used: number
          subscription_id: string
          valid_until: string
        }[]
      }
      name_seat_entity: {
        Args: { p_entity_id: string; p_entity_type: string; p_seat_id: string }
        Returns: string
      }
      need_handler_name: {
        Args: { p_id: string; p_type: string }
        Returns: string
      }
      need_response_create_task: {
        Args: { p_proposal_id: string }
        Returns: string
      }
      need_response_detail: { Args: { p_proposal_id: string }; Returns: Json }
      need_response_engaged: {
        Args: { _proposal_id: string }
        Returns: string[]
      }
      need_response_is_manager: {
        Args: { _proposal_id: string; _uid: string }
        Returns: boolean
      }
      need_response_managers: {
        Args: { _proposal_id: string }
        Returns: string[]
      }
      need_response_porteuse: {
        Args: { _proposal_id: string }
        Returns: string
      }
      need_response_register: {
        Args: { _quest_id: string; _user_id: string }
        Returns: undefined
      }
      need_response_role: {
        Args: { _proposal_id: string; _uid: string }
        Returns: string
      }
      need_response_sync_conversation: {
        Args: { _proposal_id: string }
        Returns: string
      }
      network_news: {
        Args: {
          p_before?: string
          p_id?: string
          p_kinds?: string[]
          p_limit?: number
          p_scope?: string
        }
        Returns: {
          author_avatar: string
          author_id: string
          author_name: string
          content: string
          created_at: string
          guild_id: string
          guild_name: string
          image_url: string
          item_id: string
          kind: string
          quest_id: string
          quest_title: string
          title: string
        }[]
      }
      new_membership_code: { Args: Record<PropertyKey, never>; Returns: string }
      norm_entity_name: { Args: { _s: string }; Returns: string }
      norm_registration_number: { Args: { _s: string }; Returns: string }
      notification_actor_name: { Args: { p_user: string }; Returns: string }
      notification_amount: {
        Args: { p_coins: number; p_ctg: number }
        Returns: string
      }
      notification_broadcast: {
        Args: {
          p_data?: Json
          p_key: string
          p_link: string
          p_params: Json
          p_rel_id: string
          p_rel_type: string
          p_sender: string
          p_type: string
          p_users: string[]
        }
        Returns: number
      }
      notification_client_types: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      notification_entity_admin: {
        Args: { p_id: string; p_type: string; p_user: string }
        Returns: boolean
      }
      notification_entity_label: {
        Args: { p_id: string; p_type: string }
        Returns: string
      }
      notification_entity_route: {
        Args: { p_id: string; p_type: string }
        Returns: string
      }
      notification_followers: {
        Args: { p_id: string; p_type: string }
        Returns: string[]
      }
      notification_fr_text: {
        Args: { p_key: string; p_params: Json }
        Returns: Record<string, unknown>
      }
      notification_in_entity: {
        Args: { p_id: string; p_type: string; p_user: string }
        Returns: boolean
      }
      notification_link_ok: {
        Args: {
          p_recipient: string
          p_rel_id: string
          p_rel_type: string
          p_sender: string
          p_type: string
        }
        Returns: boolean
      }
      notification_members: {
        Args: { p_id: string; p_type: string }
        Returns: string[]
      }
      notification_parse_mentions: {
        Args: { p_text: string }
        Returns: {
          eid: string
          etype: string
          kind: string
          name: string
          ord: number
          ref: string
        }[]
      }
      notification_report_types: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      notification_send_mentions: {
        Args: {
          p_actor: string
          p_content: string
          p_is_comment: boolean
          p_sender: string
          p_source_id: string
          p_target_id: string
          p_target_type: string
          p_with_bulk: boolean
        }
        Returns: number
      }
      notification_snippet: {
        Args: { p_ellipsis?: boolean; p_len: number; p_text: string }
        Returns: string
      }
      notification_target_link: {
        Args: { p_id: string; p_type: string }
        Returns: string
      }
      notification_target_name: {
        Args: { p_id: string; p_type: string }
        Returns: string
      }
      notification_uuid: { Args: { p: string }; Returns: string }
      notification_write: {
        Args: {
          p_data?: Json
          p_key: string
          p_link: string
          p_params: Json
          p_rel_id: string
          p_rel_type: string
          p_sender: string
          p_type: string
          p_user: string
        }
        Returns: boolean
      }
      notification_write_system: {
        Args: {
          p_data?: Json
          p_key: string
          p_link: string
          p_params: Json
          p_rel_id: string
          p_rel_type: string
          p_type: string
          p_user: string
        }
        Returns: boolean
      }
      notify_amendment_proposed: {
        Args: { p_amendment_id: string }
        Returns: Json
      }
      notify_application_decision: {
        Args: { p_application_id: string; p_entity_type: string }
        Returns: Json
      }
      notify_booking: {
        Args: { p_action: string; p_booking_id: string }
        Returns: Json
      }
      notify_chat_mentions: { Args: { p_message_id: string }; Returns: Json }
      notify_comment: { Args: { p_comment_id: string }; Returns: Json }
      notify_comment_upvote: { Args: { p_comment_id: string }; Returns: Json }
      notify_contract_declined: {
        Args: { p_contract_id: string }
        Returns: Json
      }
      notify_contract_signatories: {
        Args: { p_contract_id: string }
        Returns: Json
      }
      notify_contribution_logged: { Args: { p_log_id: string }; Returns: Json }
      notify_contributor_exit: { Args: { p_exit_id: string }; Returns: Json }
      notify_decision_vote: { Args: { p_poll_id: string }; Returns: Json }
      notify_entity_admins: {
        Args: {
          p_body: string
          p_entity_id: string
          p_entity_type: string
          p_title: string
          p_type: string
        }
        Returns: undefined
      }
      notify_feed_post: { Args: { p_post_id: string }; Returns: Json }
      notify_guild_deciders: {
        Args: {
          p_body: string
          p_except: string
          p_guild_id: string
          p_link: string
          p_title: string
          p_type: string
        }
        Returns: undefined
      }
      notify_join_request: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: Json
      }
      notify_need_call_scheduled: {
        Args: { p_proposal_id: string }
        Returns: Json
      }
      notify_need_response: { Args: { p_proposal_id: string }; Returns: Json }
      notify_need_response_decided: {
        Args: { p_proposal_id: string }
        Returns: Json
      }
      notify_need_response_invitation: {
        Args: { p_responder_id: string }
        Returns: Json
      }
      notify_new_follower: { Args: { p_target_user_id: string }; Returns: Json }
      notify_opportunity_matches: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      notify_partnership_accepted: {
        Args: { p_partnership_id: string }
        Returns: Json
      }
      notify_platform_admins: {
        Args: {
          p_body?: string
          p_link?: string
          p_rel_id?: string
          p_rel_type?: string
          p_title: string
          p_type: string
        }
        Returns: number
      }
      notify_pod_message: { Args: { p_message_id: string }; Returns: Json }
      notify_post_upvote: { Args: { p_post_id: string }; Returns: Json }
      notify_quest_access: {
        Args: {
          p_body: string
          p_link: string
          p_quest_id: string
          p_title: string
          p_type: string
          p_users: string[]
        }
        Returns: number
      }
      notify_quest_created: { Args: { p_quest_id: string }; Returns: Json }
      notify_quest_distribution: {
        Args: { p_distribution_id: string }
        Returns: Json
      }
      notify_quest_funded: { Args: { p_funding_id: string }; Returns: Json }
      notify_quest_need_met: { Args: { p_need_id: string }; Returns: Json }
      notify_quest_proposal: { Args: { p_proposal_id: string }; Returns: Json }
      notify_quest_update: { Args: { p_update_id: string }; Returns: Json }
      notify_role_assigned: {
        Args: { p_role_id: string; p_user_id: string }
        Returns: Json
      }
      notify_role_changed: {
        Args: { p_entity_id: string; p_entity_type: string; p_user_id: string }
        Returns: Json
      }
      notify_service_created: { Args: { p_service_id: string }; Returns: Json }
      notify_unit_invite: {
        Args: { p_entity_id: string; p_entity_type: string; p_user_id: string }
        Returns: Json
      }
      offer_quest_resources: {
        Args: { p_items: Json; p_quest_id: string }
        Returns: Json
      }
      open_need_response_conversation: {
        Args: { p_proposal_id: string }
        Returns: Json
      }
      opportunity_ping_candidates: {
        Args: Record<PropertyKey, never>
        Returns: {
          helper: string
          match_id: string
          need: string
          offer: string
          quest_id: string
          quest_title: string
          score: number
          side: string
          user_id: string
        }[]
      }
      opportunity_quest_need: { Args: { p_match_id: string }; Returns: string }
      org_type_of_kind: { Args: { _kind: string }; Returns: string }
      oversees_entity: {
        Args: { p_entity_id: string; p_entity_type: string; p_guild_id: string }
        Returns: boolean
      }
      pay_agent: {
        Args: {
          p_agent_id: string
          p_deep?: boolean
          p_kind: string
          p_unit_agent_id?: string
        }
        Returns: Json
      }
      pay_xp_reward: {
        Args: {
          p_actor: string
          p_amount?: number
          p_currency: string
          p_entity: string
          p_escrow_quest?: string
          p_key: string
          p_kind: string
          p_legacy?: boolean
          p_rel_id?: string
          p_rel_type?: string
          p_source?: string
          p_territory?: string
          p_type: string
          p_user: string
        }
        Returns: Json
      }
      perform_account_deletion: { Args: { p_user: string }; Returns: Json }
      pi_news: { Args: Record<PropertyKey, never>; Returns: Json }
      pi_news_mark_seen: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      plan_creation_used: {
        Args: { p_kind: string; p_user: string }
        Returns: number
      }
      plan_extra_cost: { Args: { p_kind: string }; Returns: number }
      plan_limit_admit: {
        Args: { p_entity_id: string; p_kind: string }
        Returns: undefined
      }
      plan_limit_value: {
        Args: {
          p_kind: string
          p_plan: Omit<
            Database["public"]["Tables"]["subscription_plans"]["Row"],
            Database["public"]["Tables"]["subscription_plans"]["ComputedFields"]
          >
        }
        Returns: number
      }
      plan_limits_waived: { Args: { p_user: string }; Returns: boolean }
      plan_of_user: {
        Args: { p_user: string }
        Returns: {
          ai_agents_enabled: boolean | null
          ai_muse_mode: string
          broadcast_enabled: boolean | null
          can_create_company: boolean
          can_create_territory: boolean | null
          code: string
          commission_discount_percentage: number
          created_at: string
          custom_guild_tools: boolean
          description: string | null
          free_quests_per_week: number
          fundraising_tools_enabled: boolean | null
          id: string
          is_public: boolean
          marketplace_fee_percent: number | null
          max_attachment_size_mb: number | null
          max_courses: number | null
          max_guild_memberships: number | null
          max_guilds_created: number | null
          max_pods: number | null
          max_services_active: number | null
          max_territories: number | null
          member_discount_percent: number
          memory_engine_enabled: boolean | null
          min_seats: number
          monthly_agent_interactions: number | null
          monthly_included_credits: number
          monthly_price_amount: number | null
          monthly_price_currency: string
          name: string
          partnership_proposals_enabled: boolean | null
          price_per_seat: boolean
          stripe_price_id: string | null
          territory_intelligence_enabled: boolean | null
          updated_at: string
          visibility_ranking: string
          xp_multiplier: number
          yearly_price_amount: number | null
        }
        SetofOptions: {
          from: "*"
          to: "subscription_plans"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      plan_revert_to_free: { Args: { p_user: string }; Returns: undefined }
      plan_subscription_member_status: {
        Args: { p_stripe_subscription_id: string }
        Returns: Json
      }
      plan_week_start: { Args: Record<PropertyKey, never>; Returns: string }
      platform_commission: {
        Args: { p_amount_cents: number; p_currency?: string; p_seller: string }
        Returns: Json
      }
      platform_commission_compute: {
        Args: {
          p_amount_cents: number
          p_flat_percent: number
          p_floor_percent: number
          p_member_discount_percent: number
          p_mode: string
          p_plan_discount_percent: number
          p_stacking: string
        }
        Returns: Json
      }
      platform_pending_actions: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          detail: string
          entity_id: string
          item_id: string
          kind: string
          link: string
          severity: string
          title: string
          total: number
        }[]
      }
      process_agent_payment: {
        Args: {
          p_agent_id: string
          p_amount: number
          p_type: string
          p_user_id: string
        }
        Returns: Json
      }
      process_give_back: {
        Args: {
          _amount_credits?: number
          _booking_id?: string
          _metadata?: Json
          _to_guild_id?: string
          _to_target_type: string
        }
        Returns: string
      }
      process_trust_renewal: {
        Args: { p_edge_id: string; p_user_id: string }
        Returns: Json
      }
      profile_active_memberships: {
        Args: { p_user_id: string }
        Returns: {
          ends_at: string
          guild_id: string
          guild_name: string
          logo_url: string
        }[]
      }
      propose_guild_quest: {
        Args: {
          p_assistant?: string
          p_description?: string
          p_guild_id: string
          p_title: string
          p_why?: string
        }
        Returns: string
      }
      propose_lieu_needs: {
        Args: { p_guild_id: string; p_items: Json; p_origin?: string }
        Returns: Json
      }
      propose_methodologies: {
        Args: { p_assistant?: string; p_items: Json; p_origin?: string }
        Returns: Json
      }
      propose_my_skills: {
        Args: { p_origin?: string; p_skills: Json }
        Returns: Json
      }
      propose_need_contribution: {
        Args: {
          p_currency?: string
          p_description?: string
          p_need_id: string
          p_requested_credits?: number
          p_requested_fiat?: number
          p_title: string
        }
        Returns: Json
      }
      propose_sector_note: {
        Args: {
          p_description_en?: string
          p_description_fr: string
          p_topic_id: string
        }
        Returns: Json
      }
      propose_skill_domain: {
        Args: {
          p_description_en?: string
          p_description_fr?: string
          p_label_en: string
          p_label_fr: string
          p_member_ids: string[]
        }
        Returns: Json
      }
      public_entity_card: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: Json
      }
      publish_quest_cadre: {
        Args: {
          p_base_version?: number
          p_intention: string
          p_modalites: Json
          p_pressenties?: string[]
          p_quest_id: string
        }
        Returns: number
      }
      purge_expired_profile_signals: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      purge_integration_drafts: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      quest_accepts_writes: {
        Args: { _quest_id: string; _user_id: string }
        Returns: boolean
      }
      quest_access_admin_view: { Args: { p_quest_id: string }; Returns: Json }
      quest_access_enforced: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      quest_access_level: {
        Args: { _quest_id: string; _user_id: string }
        Returns: string
      }
      quest_admin_user_ids: { Args: { _quest_id: string }; Returns: string[] }
      quest_affiliation_admin_ids: {
        Args: { p_entity_id: string; p_entity_type: string }
        Returns: string[]
      }
      quest_cadre: { Args: { p_quest_id: string }; Returns: Json }
      quest_cadre_check_intention: {
        Args: { p_intention: string }
        Returns: string
      }
      quest_cadre_members: { Args: { p_quest_id: string }; Returns: Json }
      quest_cadre_modalites_ok: { Args: { m: Json }; Returns: boolean }
      quest_cadre_names_ok: { Args: { n: string[] }; Returns: boolean }
      quest_cadre_require_admin: {
        Args: { _quest_id: string }
        Returns: undefined
      }
      quest_carrier: {
        Args: { p_quest: string }
        Returns: Record<string, unknown>
      }
      quest_contract_member: {
        Args: { _quest_id: string; _user_id: string }
        Returns: boolean
      }
      quest_contract_quest_id: {
        Args: { _contract_id: string }
        Returns: string
      }
      quest_credit_claims: {
        Args: { p_quest_id: string }
        Returns: {
          amount: number
          at: string
          funding_id: string
          grp: number
          user_id: string
        }[]
      }
      quest_credit_refund: {
        Args: { p_actor: string; p_quest_id: string }
        Returns: Json
      }
      quest_credit_refund_plan: {
        Args: { p_available: number; p_quest_id: string }
        Returns: {
          amount: number
          funding_id: string
          grp: number
          part: number
          user_id: string
        }[]
      }
      quest_current_cadre_version: {
        Args: { _quest_id: string }
        Returns: number
      }
      quest_distribution_recipient_ok: {
        Args: { p_quest_id: string; p_user_id: string }
        Returns: boolean
      }
      quest_effective_access: { Args: { _quest_id: string }; Returns: Json }
      quest_entity_links: {
        Args: { _entity_id?: string; _entity_type?: string; _quest_id?: string }
        Returns: {
          created_at: string
          entity_id: string
          entity_type: string
          link_id: string
          link_type: string
          logo_url: string
          name: string
          quest_id: string
          quest_title: string
          requested_by: string
          state: string
        }[]
      }
      quest_entry_mode: { Args: { _quest_id: string }; Returns: string }
      quest_escrow_amount: { Args: { p: Json }; Returns: number }
      quest_escrow_lead_ids: { Args: { p_quest_id: string }; Returns: string[] }
      quest_escrow_remainder: { Args: { p_quest_id: string }; Returns: Json }
      quest_host_request: {
        Args: { p_id: string; p_quest: string; p_type: string }
        Returns: undefined
      }
      quest_is_public: { Args: { p_quest_id: string }; Returns: boolean }
      quest_is_reprisable: { Args: { p_quest_id: string }; Returns: boolean }
      quest_join_form: { Args: { p_quest_id: string }; Returns: Json }
      quest_lineage: { Args: { p_quest_id: string }; Returns: Json }
      quest_meeting_manager: {
        Args: { _quest_id: string; _user_id: string }
        Returns: boolean
      }
      quest_member_level: {
        Args: { _quest_id: string; _user_id: string }
        Returns: number
      }
      quest_member_read_only: {
        Args: { _quest_id: string; _user_id: string }
        Returns: boolean
      }
      quest_primary_guild: { Args: { _quest_id: string }; Returns: string }
      quest_primary_guild_of: {
        Args: { _guild_id: string; _owner_id: string; _owner_type: string }
        Returns: string
      }
      quest_proposal_decider: {
        Args: { _quest_id: string; _uid: string }
        Returns: boolean
      }
      quest_register_level: {
        Args: { _quest_id: string; _user_id: string }
        Returns: number
      }
      quest_reprise_apply: {
        Args: { p_by: string; p_quest_id: string; p_snapshot: Json }
        Returns: undefined
      }
      quest_reprise_clean: { Args: { p: string }; Returns: string }
      quest_reprise_form: { Args: { p_quest_id: string }; Returns: Json }
      quest_reprise_snapshot: {
        Args: {
          p_cadre: boolean
          p_needs: string[]
          p_quest_id: string
          p_resources: string[]
          p_tasks: string[]
        }
        Returns: Json
      }
      quest_return_target: { Args: { p_reprise_id: string }; Returns: string }
      quest_returns_view: { Args: { p_quest_id: string }; Returns: Json }
      quest_team_skills: {
        Args: { p_quest_id: string }
        Returns: {
          avatar_url: string
          capability_id: string
          label: string
          label_i18n: Json
          name: string
          need_id: string
          need_label: string
          sector_topic_id: string
          similarity: number
          user_id: string
        }[]
      }
      rebuild_territory_closure: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      recognise_practitioner: {
        Args: {
          p_methodology_id: string
          p_recognised?: boolean
          p_user_id: string
        }
        Returns: undefined
      }
      recognize_need_contribution: {
        Args: { p_proposal_id: string }
        Returns: undefined
      }
      recompute_all_indicators: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      recompute_course_progress: {
        Args: { p_course: string; p_user?: string }
        Returns: undefined
      }
      recompute_natural_system_indicators: {
        Args: { p_natural_system_id: string }
        Returns: undefined
      }
      record_entity_subscription: {
        Args: {
          p_buyer: string
          p_entity_id: string
          p_entity_type: string
          p_interval: string
          p_member_discount: boolean
          p_plan_code: string
          p_seats: number
          p_stripe_customer_id: string
          p_stripe_subscription_id: string
          p_valid_until: string
        }
        Returns: Json
      }
      record_plan_subscription: {
        Args: {
          p_interval: string
          p_member_discount: boolean
          p_plan_code: string
          p_stripe_subscription_id: string
          p_user: string
          p_valid_until: string
        }
        Returns: Json
      }
      record_quest_compensation: {
        Args: {
          p_currency?: string
          p_entries: Json
          p_mode?: string
          p_note?: string
          p_quest_id: string
          p_request_id?: string
        }
        Returns: Json
      }
      record_quest_visit: { Args: { p_quest_id: string }; Returns: undefined }
      referent_from_payment: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_guild_id: string
          p_user_id: string
        }
        Returns: string
      }
      refresh_governance_weight: {
        Args: { p_user: string }
        Returns: undefined
      }
      refresh_guild_membership_from_plans: {
        Args: { _guild_id: string; _user_id: string }
        Returns: undefined
      }
      refund_quest_funding: { Args: { _quest_id: string }; Returns: Json }
      reject_quest_affiliation: {
        Args: { _affiliation_id: string }
        Returns: undefined
      }
      release_company_to_pi: {
        Args: { p_company_id: string }
        Returns: undefined
      }
      release_guild_to_pi: { Args: { p_guild_id: string }; Returns: undefined }
      release_pending_trust_xp: {
        Args: Record<PropertyKey, never>
        Returns: {
          total_released: number
          users_processed: number
        }[]
      }
      release_structure_seat: {
        Args: { p_entity_subscription_id: string; p_user_id: string }
        Returns: Json
      }
      remind_guild_dues_choice: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      remove_methodology_document: {
        Args: { p_document_id: string }
        Returns: undefined
      }
      renew_guild_membership_coins: {
        Args: {
          p_amount: number
          p_expected_period_end: string
          p_guild_source: string
          p_interval: string
          p_membership_id: string
          p_user_source: string
        }
        Returns: Json
      }
      renew_order_seats: {
        Args: { p_end: string; p_order_id: string; p_subscription_id: string }
        Returns: number
      }
      reprise_quest: {
        Args: {
          p_cadre?: boolean
          p_carrier_id?: string
          p_carrier_type?: string
          p_need_ids?: string[]
          p_resource_ids?: string[]
          p_source_id: string
          p_task_ids?: string[]
          p_territory_id: string
          p_title: string
          p_what_changes: string
        }
        Returns: Json
      }
      request_affiliation: {
        Args: { p_entity_id: string; p_entity_type: string; p_guild_id: string }
        Returns: string
      }
      request_coin_withdrawal: {
        Args: { p_amount_tokens: number }
        Returns: Json
      }
      request_company_claim: {
        Args: { p_company_id: string; p_message?: string }
        Returns: undefined
      }
      request_guild_link: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_guild_id: string
          p_link_type: string
        }
        Returns: string
      }
      request_guild_role: {
        Args: { p_message?: string; p_role_id: string }
        Returns: string
      }
      request_opportunity_help: {
        Args: { p_match_id: string; p_message: string }
        Returns: {
          conversation_id: string
          message_id: string
          recipient_id: string
        }[]
      }
      request_quest_access: {
        Args: { p_message?: string; p_quest_id: string }
        Returns: Json
      }
      request_quest_link: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_link_type: string
          p_quest_id: string
        }
        Returns: string
      }
      request_territory_stewardship: {
        Args: { p_motivation?: string; p_territory_id: string }
        Returns: string
      }
      respond_territory_stewardship_invitation: {
        Args: { p_accept: boolean; p_request_id: string }
        Returns: string
      }
      restore_company_from_pi: {
        Args: { p_company_id: string }
        Returns: undefined
      }
      restore_guild_from_pi: {
        Args: { p_guild_id: string }
        Returns: undefined
      }
      restore_quest_coins_escrow: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      revoke_quest_access: { Args: { p_grant_id: string }; Returns: undefined }
      ritual_occurrence_quest_id: {
        Args: { _occurrence_id: string }
        Returns: string
      }
      ritual_quest_id: { Args: { _ritual_id: string }; Returns: string }
      room_allows: {
        Args: { p_action: string; p_room_id: string; p_user_id: string }
        Returns: boolean
      }
      save_affiliation_categories: {
        Args: { p_categories: Json; p_guild_id: string }
        Returns: undefined
      }
      save_assistant_proposals: {
        Args: {
          p_assistant?: string
          p_guild_id?: string
          p_items: Json
          p_origin?: string
          p_quest_id: string
        }
        Returns: Json
      }
      save_integration_draft: {
        Args: { p_assistant?: string; p_payload: Json }
        Returns: string
      }
      save_natural_scan: {
        Args: { p_error?: string; p_systems: Json; p_territory: string }
        Returns: number
      }
      schedule_need_discovery_call: {
        Args: { p_at: string; p_proposal_id: string }
        Returns: Json
      }
      search_index_keyword: {
        Args: {
          p_allowed_keys?: string[]
          p_authenticated?: boolean
          p_match_count?: number
          p_query: string
          p_types?: string[]
        }
        Returns: {
          body: string
          entity_id: string
          entity_type: string
          similarity: number
          territories: string[]
          title: string
          topics: string[]
          url: string
        }[]
      }
      search_integration_entities: {
        Args: { p_kinds: string[]; p_query: string }
        Returns: {
          claimable: boolean
          detail: string
          i_am_admin: boolean
          id: string
          kind: string
          name: string
        }[]
      }
      search_join_entities: {
        Args: {
          p_guild_id: string
          p_name: string
          p_number?: string
          p_website?: string
        }
        Returns: {
          can_order: boolean
          entity_type: string
          has_seats: boolean
          id: string
          is_mine: boolean
          kind: string
          logo_url: string
          name: string
          same: boolean
          town: string
        }[]
      }
      seat_spaces: {
        Args: {
          p_entity_id?: string
          p_entity_type?: string
          p_guild_id?: string
        }
        Returns: Json
      }
      send_broadcast: {
        Args: {
          p_attachment_name?: string
          p_attachment_url?: string
          p_audience?: Json
          p_content: string
          p_guild_id: string
          p_link_url?: string
          p_recipient_ids: string[]
          p_sender_type: string
          p_subject: string
        }
        Returns: {
          broadcast_id: string
          conversation_id: string
          message_id: string
          recipient_id: string
        }[]
      }
      send_notifications: { Args: { p_notifications: Json }; Returns: Json }
      send_quest_return: {
        Args: {
          p_description?: string
          p_failed?: string
          p_kind: string
          p_reprise_id: string
          p_subtask_id?: string
          p_title?: string
          p_worked?: string
        }
        Returns: string
      }
      set_ctg_exchange_rate: {
        Args: { p_admin_id: string; p_new_rate: number; p_reason?: string }
        Returns: Json
      }
      set_entity_deleted: {
        Args: { p_deleted: boolean; p_id: string; p_kind: string }
        Returns: undefined
      }
      set_guild_admin_entity: {
        Args: {
          p_add: boolean
          p_entity_id: string
          p_entity_type: string
          p_guild_id: string
        }
        Returns: undefined
      }
      set_guild_quest_access_default: {
        Args: { p_guild_id: string; p_min_level?: string; p_mode: string }
        Returns: undefined
      }
      set_guild_quest_access_levels: {
        Args: {
          p_guild_id: string
          p_plan_codes: string[]
          p_role_codes: string[]
        }
        Returns: Json
      }
      set_methodology_catalog: {
        Args: { p_guild_id: string; p_methodology_id: string }
        Returns: boolean
      }
      set_methodology_deleted: {
        Args: { p_deleted: boolean; p_methodology_id: string }
        Returns: undefined
      }
      set_methodology_steward: {
        Args: { p_add?: boolean; p_methodology_id: string; p_user_id: string }
        Returns: undefined
      }
      set_need_response_shares: {
        Args: { p_proposal_id: string; p_shares: Json }
        Returns: Json
      }
      set_opportunity_feedback: {
        Args: { p_match_id: string; p_verdict: string }
        Returns: undefined
      }
      set_opportunity_trust_given: {
        Args: { p_outcome_id: string }
        Returns: undefined
      }
      set_plan_commission_discount: {
        Args: { p_percent: number; p_plan_id: string }
        Returns: number
      }
      set_plan_subscription_discount: {
        Args: { p_member_discount: boolean; p_stripe_subscription_id: string }
        Returns: undefined
      }
      set_platform_commission_settings: {
        Args: {
          p_apply_plan_discount: boolean
          p_commission_mode: string
          p_discount_stacking: string
          p_flat_percent: number
          p_floor_percent: number
          p_member_discount_percent: number
        }
        Returns: {
          apply_plan_discount: boolean
          commission_mode: string
          discount_stacking: string
          flat_percent: number
          floor_percent: number
          id: boolean
          member_discount_percent: number
          updated_at: string
          updated_by: string | null
        }
        SetofOptions: {
          from: "*"
          to: "platform_commission_settings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_practice_visibility: {
        Args: { p_methodology_id: string; p_show: boolean }
        Returns: undefined
      }
      set_quest_access: {
        Args: { p_min_level?: string; p_mode: string; p_quest_id: string }
        Returns: Json
      }
      set_quest_entry_mode: {
        Args: { p_mode: string; p_quest_id: string }
        Returns: undefined
      }
      set_quest_intention: {
        Args: { p_intention: string; p_quest_id: string }
        Returns: undefined
      }
      set_quest_member_edit: {
        Args: { p_can_edit: boolean; p_quest_id: string; p_user_id: string }
        Returns: undefined
      }
      set_quest_primary_host: {
        Args: { p_by: string; p_id: string; p_quest: string; p_type: string }
        Returns: undefined
      }
      set_quest_register_entry: {
        Args: {
          p_ends_at?: string
          p_level: string
          p_quest_id: string
          p_user_id: string
        }
        Returns: undefined
      }
      set_quest_reprise_open: {
        Args: { p_open: boolean; p_quest_id: string }
        Returns: undefined
      }
      set_referent: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_guild_id: string
          p_leaves?: boolean
          p_reason?: string
          p_user_id: string
        }
        Returns: undefined
      }
      set_user_role:
        | {
            Args: {
              _actor_id: string
              _grant: boolean
              _role: Database["public"]["Enums"]["app_role"]
              _target_user_id: string
            }
            Returns: undefined
          }
        | {
            Args: {
              _grant: boolean
              _role: Database["public"]["Enums"]["app_role"]
              _target_user_id: string
            }
            Returns: undefined
          }
      settle_quest_escrow_remainders: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      share_profile_signals: { Args: { p_signals: Json }; Returns: Json }
      simulate_platform_commission: {
        Args: {
          p_amount_cents: number
          p_is_member?: boolean
          p_plan_discount_percent?: number
          p_settings?: Json
        }
        Returns: Json
      }
      site_host: { Args: { _url: string }; Returns: string }
      site_quest_decision: {
        Args: {
          p_closes_at?: string
          p_description: string
          p_multi_select?: boolean
          p_options?: string[]
          p_quest_id: string
          p_ref: string
          p_source: string
          p_title: string
        }
        Returns: Json
      }
      site_quest_meeting: {
        Args: {
          p_description: string
          p_duration_minutes?: number
          p_quest_id: string
          p_ref: string
          p_source: string
          p_starts_at: string
          p_title: string
          p_visio_link?: string
        }
        Returns: Json
      }
      site_quest_write_check: {
        Args: { p_quest_id: string; p_ref: string; p_source: string }
        Returns: string
      }
      skim_capability_services: { Args: { p_apply?: boolean }; Returns: Json }
      spend_user_coins: {
        Args: {
          _amount: number
          _related_entity_id?: string
          _related_entity_type?: string
          _source?: string
          _type: string
        }
        Returns: undefined
      }
      spend_user_credits: {
        Args: {
          _amount: number
          _related_entity_id?: string
          _related_entity_type?: string
          _source?: string
          _type: string
        }
        Returns: undefined
      }
      stewarded_company_ids: { Args: { p_user_id: string }; Returns: string[] }
      stewarded_guild_ids: { Args: { p_user_id: string }; Returns: string[] }
      structure_seat_members: {
        Args: { p_entity_subscription_id: string }
        Returns: {
          avatar_url: string
          has_other_plan: boolean
          has_seat: boolean
          name: string
          user_id: string
        }[]
      }
      submit_quest_contribution: { Args: { p_row: Json }; Returns: string }
      subscription_payer_is_member: {
        Args: { p_entity_id: string; p_entity_type: string; p_user: string }
        Returns: boolean
      }
      subtask_paid_in_credits: {
        Args: { p_subtask_id: string }
        Returns: boolean
      }
      suggest_entity_details: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_guild_id: string
          p_kind?: string
          p_territory_id?: string
        }
        Returns: string
      }
      suggest_entity_edit: {
        Args: {
          p_assistant?: string
          p_changes: Json
          p_entity_id: string
          p_entity_type: string
          p_reason?: string
        }
        Returns: string
      }
      sync_plan_subscription: {
        Args: {
          p_seats: number
          p_stripe_subscription_id: string
          p_valid_until: string
        }
        Returns: Json
      }
      take_back_seat: {
        Args: { p_reason?: string; p_seat_id: string }
        Returns: undefined
      }
      take_quest_task: { Args: { p_subtask_id: string }; Returns: undefined }
      territory_activity_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          entities: number
          memories: number
          quests: number
          territory_id: string
          top_topics: string[]
        }[]
      }
      territory_has_steward: { Args: { p_territory: string }; Returns: boolean }
      territory_highlights: {
        Args: { p_limit?: number; p_territory_id: string }
        Returns: Json
      }
      territory_member_count: {
        Args: { p_territory_ids: string[] }
        Returns: number
      }
      territory_natural_systems: {
        Args: { p_group?: string; p_limit?: number; p_territory_id: string }
        Returns: {
          description: string
          group_key: string
          group_total: number
          health_index: number
          id: string
          kingdom: string
          name: string
          picture_url: string
          system_type: string
        }[]
      }
      territory_needs: {
        Args: {
          p_category?: string
          p_limit?: number
          p_offset?: number
          p_territory_id: string
          p_within?: string
        }
        Returns: Json
      }
      territory_public_stewards: {
        Args: { p_territory_id: string }
        Returns: {
          avatar_url: string
          name: string
          user_id: string
        }[]
      }
      territory_stewardship_grant: {
        Args: {
          p_note: string
          p_request_id: string
          p_tag: string
          p_territory: string
          p_user: string
        }
        Returns: undefined
      }
      territorygame_funnel: {
        Args: { p_days?: number }
        Returns: {
          detail: string
          event: string
          sessions: number
        }[]
      }
      territorygame_submit: {
        Args: {
          p_end: string
          p_player: string
          p_pseudo: string
          p_role: string
          p_score: number
          p_secret: string
          p_territory: string
        }
        Returns: number
      }
      territorygame_top: {
        Args: { p_limit?: number; p_player?: string }
        Returns: {
          me: boolean
          pseudo: string
          rank: number
          territories: number
          total: number
        }[]
      }
      territorygame_track: {
        Args: {
          p_event: string
          p_lang?: string
          p_level?: number
          p_session: string
          p_step?: string
          p_territory?: string
          p_value?: string
        }
        Returns: boolean
      }
      topic_overview: {
        Args: { p_limit?: number; p_topic_id: string }
        Returns: Json
      }
      transfer_credits: {
        Args: {
          _amount: number
          _note?: string
          _source_guild_id?: string
          _target_id: string
          _target_type: string
        }
        Returns: undefined
      }
      transfer_ctg: {
        Args: {
          p_amount: number
          p_from_user_id: string
          p_note?: string
          p_to_user_id: string
        }
        Returns: Json
      }
      ungroup_capability: { Args: { p_id: string }; Returns: undefined }
      unmerge_capability: { Args: { p_id: string }; Returns: undefined }
      update_living_system_external_data: {
        Args: { p_natural_system_id: string }
        Returns: undefined
      }
      update_methodology: {
        Args: {
          p_audiences?: string[]
          p_cover_image_url?: string
          p_description?: string
          p_expected_version: number
          p_facets?: Json
          p_language?: string
          p_license?: string
          p_methodology_id: string
          p_note?: string
          p_summary?: string
          p_title: string
          p_topic_ids?: string[]
        }
        Returns: number
      }
      upsert_stewardship_edge: {
        Args: {
          _context_guild_id?: string
          _context_quest_id?: string
          _context_territory_id?: string
          _created_by?: string
          _delta_score?: number
          _edge_type?: Database["public"]["Enums"]["trust_edge_type"]
          _from_id: string
          _from_type: Database["public"]["Enums"]["trust_node_type"]
          _tags?: string[]
          _to_id: string
          _to_type: Database["public"]["Enums"]["trust_node_type"]
        }
        Returns: string
      }
      use_case_assistant_signals: {
        Args: { p_user: string }
        Returns: {
          n: number
          points: number
          signal: string
          use_case: string
        }[]
      }
      use_case_coverage: { Args: Record<PropertyKey, never>; Returns: Json }
      use_case_scores: {
        Args: Record<PropertyKey, never>
        Returns: {
          confirmed: boolean
          score: number
          signals: Json
          use_case: string
        }[]
      }
      use_case_signals: {
        Args: { p_user: string }
        Returns: {
          n: number
          points: number
          signal: string
          use_case: string
        }[]
      }
      use_solidarity_code: {
        Args: {
          _code: string
          _guild_id: string
          _minutes?: number
          _plan_code: string
          _reserve: boolean
          _user_id: string
        }
        Returns: {
          amount_off_cents: number
          on_renewals: boolean
          reason: string
          use_id: string
        }[]
      }
      verify_contribution: {
        Args: { p_contribution_id: string }
        Returns: Json
      }
      withdraw_need_coresponder: {
        Args: { p_responder_id: string }
        Returns: undefined
      }
      withdraw_practice: {
        Args: { p_methodology_id: string }
        Returns: undefined
      }
      withdraw_quest_return: { Args: { p_id: string }; Returns: undefined }
    }
    Enums: {
      api_method: "GET" | "POST" | "STATIC_FILE"
      app_role: "admin" | "moderator" | "user" | "superadmin"
      billing_entity_type:
        | "user"
        | "guild"
        | "entity"
        | "territory"
        | "platform"
        | "commons"
      content_sensitivity: "public" | "restricted" | "private"
      contribution_type_enum:
        | "TIME"
        | "EXPENSES"
        | "SUPPLIES"
        | "EQUIPMENT"
        | "FACILITIES"
        | "SALES"
        | "ROYALTY"
        | "FINDERS_FEE"
        | "OTHER"
      dataset_fetch_method: "API" | "SCRAPER" | "STATIC_IMPORT"
      dataset_granularity:
        | "GLOBAL"
        | "COUNTRY"
        | "NUTS1"
        | "NUTS2"
        | "NUTS3"
        | "BIOREGION"
        | "CUSTOM"
      dataset_type: "FOREST_NAVIGATOR" | "COPERNICUS" | "GBIF" | "CUSTOM"
      difficulty_level: "standard" | "x1_5" | "x2" | "x3"
      eco_category:
        | "observation"
        | "restoration"
        | "governance"
        | "knowledge"
        | "none"
      exit_type:
        | "voluntary"
        | "graceful_withdrawal"
        | "involuntary_cause"
        | "involuntary_no_cause"
        | "abandonment"
      guild_application_status: "PENDING" | "APPROVED" | "REJECTED"
      guild_join_policy: "OPEN" | "APPROVAL_REQUIRED" | "INVITE_ONLY"
      guild_member_role: "ADMIN" | "MEMBER"
      guild_type: "GUILD" | "NETWORK" | "COLLECTIVE"
      ics_feed_type:
        | "PERSONAL_ALL"
        | "PERSONAL_ONLY_BOOKINGS"
        | "PERSONAL_ONLY_RITUALS"
        | "CUSTOM"
      leaver_class: "good" | "graceful" | "bad"
      monetization_type: "FREE" | "PAID" | "MIXED"
      natural_system_kingdom:
        | "plants"
        | "animals"
        | "fungi_lichens"
        | "microorganisms"
        | "multi_species_guild"
        | "ecosystem"
      natural_system_type:
        | "river"
        | "wetland"
        | "forest"
        | "soil_system"
        | "pollinator_network"
        | "species_guild"
        | "other"
      natural_system_type_v2:
        | "river_watershed"
        | "wetland_peatland"
        | "forest_woodland"
        | "soil_system_agroecosystem"
        | "grassland_meadow"
        | "urban_ecosystem"
        | "mountain_slope"
        | "coastline_estuary"
        | "aquifer_spring"
        | "climate_cell"
        | "other"
      ns_link_type: "user" | "entity" | "territory" | "quest"
      pod_member_role: "HOST" | "MEMBER"
      pod_type: "QUEST_POD" | "STUDY_POD"
      quest_status:
        | "OPEN"
        | "IN_PROGRESS"
        | "COMPLETED"
        | "OPEN_FOR_PROPOSALS"
        | "ACTIVE"
        | "CANCELLED"
        | "DRAFT"
        | "IDEA"
      ritual_access_type:
        | "PUBLIC"
        | "MEMBERS"
        | "ROLES"
        | "XP_THRESHOLD"
        | "SHARE_CLASS"
        | "INVITE_ONLY"
      ritual_frequency:
        | "WEEKLY"
        | "BIWEEKLY"
        | "MONTHLY"
        | "QUARTERLY"
        | "CUSTOM"
      ritual_session_type:
        | "INFORMAL_HANGING"
        | "EMOTIONAL_CHECKIN"
        | "GUILD_ASSEMBLY"
        | "MASTERMIND"
        | "LEARNING_LAB"
        | "SPRINT_ALIGNMENT"
        | "CONFLICT_RESOLUTION"
        | "VISIONARY_SESSION"
        | "CROSS_GUILD_FEDERATION"
        | "CELEBRATION"
      subscription_status: "ACTIVE" | "CANCELED" | "EXPIRED" | "TRIAL"
      territorial_granularity:
        | "COUNTRY"
        | "NUTS1"
        | "NUTS2"
        | "NUTS3"
        | "DISTRICT_OR_COMMUNE"
        | "CUSTOM_PERIMETER"
      territorial_precision_level:
        | "STRICT_MATCH"
        | "PERIMETER_MATCH"
        | "BIOREGIONAL_MATCH"
      territory_level:
        | "TOWN"
        | "REGION"
        | "NATIONAL"
        | "OTHER"
        | "LOCALITY"
        | "PROVINCE"
        | "CONTINENT"
        | "GLOBAL"
        | "BIOREGION"
      trust_edge_type:
        | "skill_trust"
        | "reliability"
        | "collaboration"
        | "stewardship"
        | "financial_trust"
      trust_node_type:
        | "profile"
        | "guild"
        | "quest"
        | "service"
        | "partner_entity"
        | "territory"
        | "natural_system"
      trust_status: "active" | "outdated" | "retracted"
      trust_visibility: "public" | "network" | "private"
      xp_transaction_type: "ACTION_SPEND" | "REWARD" | "ADJUSTMENT" | "REFUND"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      api_method: ["GET", "POST", "STATIC_FILE"],
      app_role: ["admin", "moderator", "user", "superadmin"],
      billing_entity_type: [
        "user",
        "guild",
        "entity",
        "territory",
        "platform",
        "commons",
      ],
      content_sensitivity: ["public", "restricted", "private"],
      contribution_type_enum: [
        "TIME",
        "EXPENSES",
        "SUPPLIES",
        "EQUIPMENT",
        "FACILITIES",
        "SALES",
        "ROYALTY",
        "FINDERS_FEE",
        "OTHER",
      ],
      dataset_fetch_method: ["API", "SCRAPER", "STATIC_IMPORT"],
      dataset_granularity: [
        "GLOBAL",
        "COUNTRY",
        "NUTS1",
        "NUTS2",
        "NUTS3",
        "BIOREGION",
        "CUSTOM",
      ],
      dataset_type: ["FOREST_NAVIGATOR", "COPERNICUS", "GBIF", "CUSTOM"],
      difficulty_level: ["standard", "x1_5", "x2", "x3"],
      eco_category: [
        "observation",
        "restoration",
        "governance",
        "knowledge",
        "none",
      ],
      exit_type: [
        "voluntary",
        "graceful_withdrawal",
        "involuntary_cause",
        "involuntary_no_cause",
        "abandonment",
      ],
      guild_application_status: ["PENDING", "APPROVED", "REJECTED"],
      guild_join_policy: ["OPEN", "APPROVAL_REQUIRED", "INVITE_ONLY"],
      guild_member_role: ["ADMIN", "MEMBER"],
      guild_type: ["GUILD", "NETWORK", "COLLECTIVE"],
      ics_feed_type: [
        "PERSONAL_ALL",
        "PERSONAL_ONLY_BOOKINGS",
        "PERSONAL_ONLY_RITUALS",
        "CUSTOM",
      ],
      leaver_class: ["good", "graceful", "bad"],
      monetization_type: ["FREE", "PAID", "MIXED"],
      natural_system_kingdom: [
        "plants",
        "animals",
        "fungi_lichens",
        "microorganisms",
        "multi_species_guild",
        "ecosystem",
      ],
      natural_system_type: [
        "river",
        "wetland",
        "forest",
        "soil_system",
        "pollinator_network",
        "species_guild",
        "other",
      ],
      natural_system_type_v2: [
        "river_watershed",
        "wetland_peatland",
        "forest_woodland",
        "soil_system_agroecosystem",
        "grassland_meadow",
        "urban_ecosystem",
        "mountain_slope",
        "coastline_estuary",
        "aquifer_spring",
        "climate_cell",
        "other",
      ],
      ns_link_type: ["user", "entity", "territory", "quest"],
      pod_member_role: ["HOST", "MEMBER"],
      pod_type: ["QUEST_POD", "STUDY_POD"],
      quest_status: [
        "OPEN",
        "IN_PROGRESS",
        "COMPLETED",
        "OPEN_FOR_PROPOSALS",
        "ACTIVE",
        "CANCELLED",
        "DRAFT",
        "IDEA",
      ],
      ritual_access_type: [
        "PUBLIC",
        "MEMBERS",
        "ROLES",
        "XP_THRESHOLD",
        "SHARE_CLASS",
        "INVITE_ONLY",
      ],
      ritual_frequency: [
        "WEEKLY",
        "BIWEEKLY",
        "MONTHLY",
        "QUARTERLY",
        "CUSTOM",
      ],
      ritual_session_type: [
        "INFORMAL_HANGING",
        "EMOTIONAL_CHECKIN",
        "GUILD_ASSEMBLY",
        "MASTERMIND",
        "LEARNING_LAB",
        "SPRINT_ALIGNMENT",
        "CONFLICT_RESOLUTION",
        "VISIONARY_SESSION",
        "CROSS_GUILD_FEDERATION",
        "CELEBRATION",
      ],
      subscription_status: ["ACTIVE", "CANCELED", "EXPIRED", "TRIAL"],
      territorial_granularity: [
        "COUNTRY",
        "NUTS1",
        "NUTS2",
        "NUTS3",
        "DISTRICT_OR_COMMUNE",
        "CUSTOM_PERIMETER",
      ],
      territorial_precision_level: [
        "STRICT_MATCH",
        "PERIMETER_MATCH",
        "BIOREGIONAL_MATCH",
      ],
      territory_level: [
        "TOWN",
        "REGION",
        "NATIONAL",
        "OTHER",
        "LOCALITY",
        "PROVINCE",
        "CONTINENT",
        "GLOBAL",
        "BIOREGION",
      ],
      trust_edge_type: [
        "skill_trust",
        "reliability",
        "collaboration",
        "stewardship",
        "financial_trust",
      ],
      trust_node_type: [
        "profile",
        "guild",
        "quest",
        "service",
        "partner_entity",
        "territory",
        "natural_system",
      ],
      trust_status: ["active", "outdated", "retracted"],
      trust_visibility: ["public", "network", "private"],
      xp_transaction_type: ["ACTION_SPEND", "REWARD", "ADJUSTMENT", "REFUND"],
    },
  },
} as const
