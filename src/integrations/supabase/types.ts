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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      bowling_heat_entries: {
        Row: {
          created_at: string
          heat_id: string
          id: string
          lane: number
          score: number | null
          source_heat_id: string | null
          team_id: string | null
          tiebreak_score: number | null
        }
        Insert: {
          created_at?: string
          heat_id: string
          id?: string
          lane: number
          score?: number | null
          source_heat_id?: string | null
          team_id?: string | null
          tiebreak_score?: number | null
        }
        Update: {
          created_at?: string
          heat_id?: string
          id?: string
          lane?: number
          score?: number | null
          source_heat_id?: string | null
          team_id?: string | null
          tiebreak_score?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "bowling_heat_entries_heat_id_fkey"
            columns: ["heat_id"]
            isOneToOne: false
            referencedRelation: "bowling_heats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bowling_heat_entries_source_heat_id_fkey"
            columns: ["source_heat_id"]
            isOneToOne: false
            referencedRelation: "bowling_heats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bowling_heat_entries_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      bowling_heats: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          heat_order: number
          id: string
          round: number
          scheduled_at: string | null
          stage: string
          status: string
          tiebreak_note: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          version: number
          winner_team_id: string | null
        }
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          heat_order: number
          id?: string
          round: number
          scheduled_at?: string | null
          stage?: string
          status?: string
          tiebreak_note?: string | null
          tournament_id: string
          venue?: string | null
          venue_address?: string | null
          version?: number
          winner_team_id?: string | null
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          heat_order?: number
          id?: string
          round?: number
          scheduled_at?: string | null
          stage?: string
          status?: string
          tiebreak_note?: string | null
          tournament_id?: string
          venue?: string | null
          venue_address?: string | null
          version?: number
          winner_team_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bowling_heats_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bowling_heats_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bowling_heats_winner_team_id_fkey"
            columns: ["winner_team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      captain_shortlist: {
        Row: {
          captain_id: string
          created_at: string
          id: string
          note: string | null
          player_id: string
          tournament_id: string
        }
        Insert: {
          captain_id: string
          created_at?: string
          id?: string
          note?: string | null
          player_id: string
          tournament_id: string
        }
        Update: {
          captain_id?: string
          created_at?: string
          id?: string
          note?: string | null
          player_id?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "captain_shortlist_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "captain_shortlist_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      clubs: {
        Row: {
          active: boolean
          code: string
          created_at: string
          name_ar: string
          name_en: string
        }
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          name_ar: string
          name_en: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          name_ar?: string
          name_en?: string
        }
        Relationships: []
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string | null
          status: string
          template_name: string
        }
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string | null
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string | null
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      athlete_import_batches: {
        Row: {
          applied_at: string
          id: string
          payload_digest: string
          row_count: number
        }
        Insert: {
          applied_at?: string
          id: string
          payload_digest: string
          row_count: number
        }
        Update: {
          applied_at?: string
          id?: string
          payload_digest?: string
          row_count?: number
        }
        Relationships: []
      }
      fixture_draw_logistics: {
        Row: {
          fixture_draw_id: string
          fixture_key: string
          id: string
          notes: string | null
          scheduled_at: string | null
          updated_at: string
          updated_by: string | null
          venue: string | null
          venue_address: string | null
          version: number
        }
        Insert: {
          fixture_draw_id: string
          fixture_key: string
          id?: string
          notes?: string | null
          scheduled_at?: string | null
          updated_at?: string
          updated_by?: string | null
          venue?: string | null
          venue_address?: string | null
          version?: number
        }
        Update: {
          fixture_draw_id?: string
          fixture_key?: string
          id?: string
          notes?: string | null
          scheduled_at?: string | null
          updated_at?: string
          updated_by?: string | null
          venue?: string | null
          venue_address?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "fixture_draw_logistics_fixture_draw_id_fkey"
            columns: ["fixture_draw_id"]
            isOneToOne: false
            referencedRelation: "fixture_draws"
            referencedColumns: ["id"]
          },
        ]
      }
      fixture_draws: {
        Row: {
          algorithm_version: string
          created_at: string
          created_by: string | null
          fairness_summary: Json
          fixture_manifest: Json
          id: string
          idempotency_key: string
          published_at: string | null
          random_seed: string
          revision: number
          source_standings_revision: string | null
          status: string
          superseded_at: string | null
          superseded_by: string | null
          superseded_code: string | null
          superseded_reason: string | null
          team_snapshot_hash: string
          tournament_id: string
        }
        Insert: {
          algorithm_version: string
          created_at?: string
          created_by?: string | null
          fairness_summary: Json
          fixture_manifest: Json
          id?: string
          idempotency_key: string
          published_at?: string | null
          random_seed: string
          revision: number
          source_standings_revision?: string | null
          status: string
          superseded_at?: string | null
          superseded_by?: string | null
          superseded_code?: string | null
          superseded_reason?: string | null
          team_snapshot_hash: string
          tournament_id: string
        }
        Update: {
          algorithm_version?: string
          created_at?: string
          created_by?: string | null
          fairness_summary?: Json
          fixture_manifest?: Json
          id?: string
          idempotency_key?: string
          published_at?: string | null
          random_seed?: string
          revision?: number
          source_standings_revision?: string | null
          status?: string
          superseded_at?: string | null
          superseded_by?: string | null
          superseded_code?: string | null
          superseded_reason?: string | null
          team_snapshot_hash?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fixture_draws_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fixture_draws_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      invited_guests: {
        Row: {
          created_at: string
          email: string
          athlete_number: string | null
          full_name_ar: string | null
          full_name_en: string | null
          gender: string
          id: string
          phone: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          email: string
          athlete_number?: string | null
          full_name_ar?: string | null
          full_name_en?: string | null
          gender: string
          id?: string
          phone?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string
          athlete_number?: string | null
          full_name_ar?: string | null
          full_name_en?: string | null
          gender?: string
          id?: string
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      login_otps: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          email: string
          expires_at: string
          id: string
          issued_by: string | null
          reservation_id: string | null
          reserved_at: string | null
          used_at: string | null
        }
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          email: string
          expires_at: string
          id?: string
          issued_by?: string | null
          reservation_id?: string | null
          reserved_at?: string | null
          used_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          issued_by?: string | null
          reservation_id?: string | null
          reserved_at?: string | null
          used_at?: string | null
        }
        Relationships: []
      }
      match_attendance: {
        Row: {
          id: string
          match_id: string
          scanned_at: string
          scanned_by: string
          team_id: string
          user_id: string
        }
        Insert: {
          id?: string
          match_id: string
          scanned_at?: string
          scanned_by: string
          team_id: string
          user_id: string
        }
        Update: {
          id?: string
          match_id?: string
          scanned_at?: string
          scanned_by?: string
          team_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_attendance_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "tournament_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_attendance_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_attendance_counters: {
        Row: {
          count: number
          match_id: string
          team_id: string
          tournament_id: string
          updated_at: string
          version: number
        }
        Insert: {
          count?: number
          match_id: string
          team_id: string
          tournament_id: string
          updated_at?: string
          version?: number
        }
        Update: {
          count?: number
          match_id?: string
          team_id?: string
          tournament_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "match_attendance_counters_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "tournament_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_attendance_counters_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_attendance_counters_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_attendance_counters_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      match_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          match_id: string
          minute: number | null
          note: string | null
          team_id: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          match_id: string
          minute?: number | null
          note?: string | null
          team_id?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          match_id?: string
          minute?: number | null
          note?: string | null
          team_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "match_events_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "tournament_matches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_events_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      match_lineup_publications: {
        Row: {
          created_at: string
          id: string
          match_id: string
          published_at: string
          published_by: string | null
          team_id: string
          tournament_id: string
          version: number
        }
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          published_at?: string
          published_by?: string | null
          team_id: string
          tournament_id: string
          version?: number
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          published_at?: string
          published_by?: string | null
          team_id?: string
          tournament_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "match_lineup_publications_match_ownership_fkey"
            columns: ["match_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_matches"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "match_lineup_publications_team_ownership_fkey"
            columns: ["team_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id", "tournament_id"]
          },
        ]
      }
      match_lineups: {
        Row: {
          created_at: string
          id: string
          is_captain: boolean
          lineup_role: string
          match_id: string
          participant_id: string
          position: string | null
          shirt_number: number | null
          team_id: string
          tournament_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_captain?: boolean
          lineup_role: string
          match_id: string
          participant_id: string
          position?: string | null
          shirt_number?: number | null
          team_id: string
          tournament_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_captain?: boolean
          lineup_role?: string
          match_id?: string
          participant_id?: string
          position?: string | null
          shirt_number?: number | null
          team_id?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_lineups_participant_ownership_fkey"
            columns: ["participant_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_participants"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "match_lineups_publication_fkey"
            columns: ["match_id", "tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "match_lineup_publications"
            referencedColumns: ["match_id", "tournament_id", "team_id"]
          },
        ]
      }
      match_result_history: {
        Row: {
          acted_by: string | null
          created_at: string
          id: string
          match_id: string
          new_result: Json
          old_result: Json | null
          reason: string
          revision: number
          tournament_id: string
        }
        Insert: {
          acted_by?: string | null
          created_at?: string
          id?: string
          match_id: string
          new_result: Json
          old_result?: Json | null
          reason: string
          revision: number
          tournament_id: string
        }
        Update: {
          acted_by?: string | null
          created_at?: string
          id?: string
          match_id?: string
          new_result?: Json
          old_result?: Json | null
          reason?: string
          revision?: number
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_result_history_match_ownership_fkey"
            columns: ["match_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_matches"
            referencedColumns: ["id", "tournament_id"]
          },
        ]
      }
      match_rsvps: {
        Row: {
          created_at: string
          id: string
          match_id: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          match_id: string
          status: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          match_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_rsvps_match_id_fkey"
            columns: ["match_id"]
            isOneToOne: false
            referencedRelation: "tournament_matches"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_reads: {
        Row: {
          id: string
          notification_id: string
          read_at: string
          user_id: string
        }
        Insert: {
          id?: string
          notification_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          id?: string
          notification_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_reads_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body_ar: string | null
          body_en: string | null
          created_at: string
          id: string
          priority: string
          sent_by: string | null
          title_ar: string
          title_en: string
          type: string
        }
        Insert: {
          body_ar?: string | null
          body_en?: string | null
          created_at?: string
          id?: string
          priority?: string
          sent_by?: string | null
          title_ar: string
          title_en: string
          type?: string
        }
        Update: {
          body_ar?: string | null
          body_en?: string | null
          created_at?: string
          id?: string
          priority?: string
          sent_by?: string | null
          title_ar?: string
          title_en?: string
          type?: string
        }
        Relationships: []
      }
      password_change_requirements: {
        Row: {
          auth_attempt_id: string | null
          auth_write_lease_until: string | null
          completed_at: string | null
          completion_id: string | null
          completion_key: string | null
          completion_lease_until: string | null
          created_at: string
          cycle_id: string
          key_version: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          auth_attempt_id?: string | null
          auth_write_lease_until?: string | null
          completed_at?: string | null
          completion_id?: string | null
          completion_key?: string | null
          completion_lease_until?: string | null
          created_at?: string
          cycle_id: string
          key_version?: string
          status: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth_attempt_id?: string | null
          auth_write_lease_until?: string | null
          completed_at?: string | null
          completion_id?: string | null
          completion_key?: string | null
          completion_lease_until?: string | null
          created_at?: string
          cycle_id?: string
          key_version?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      player_endorsements: {
        Row: {
          created_at: string
          endorser_id: string
          id: string
          player_id: string
          position: string | null
          sport_id: string
        }
        Insert: {
          created_at?: string
          endorser_id: string
          id?: string
          player_id: string
          position?: string | null
          sport_id: string
        }
        Update: {
          created_at?: string
          endorser_id?: string
          id?: string
          player_id?: string
          position?: string | null
          sport_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "player_endorsements_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
        ]
      }
      player_sport_profiles: {
        Row: {
          availability: string[]
          bio: string | null
          created_at: string
          id: string
          looking_for_team: boolean
          position: string | null
          preferred_side: string | null
          secondary_position: string | null
          skill_level: number
          sport_id: string
          updated_at: string
          user_id: string
          years_playing: number | null
        }
        Insert: {
          availability?: string[]
          bio?: string | null
          created_at?: string
          id?: string
          looking_for_team?: boolean
          position?: string | null
          preferred_side?: string | null
          secondary_position?: string | null
          skill_level?: number
          sport_id: string
          updated_at?: string
          user_id: string
          years_playing?: number | null
        }
        Update: {
          availability?: string[]
          bio?: string | null
          created_at?: string
          id?: string
          looking_for_team?: boolean
          position?: string | null
          preferred_side?: string | null
          secondary_position?: string | null
          skill_level?: number
          sport_id?: string
          updated_at?: string
          user_id?: string
          years_playing?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "player_sport_profiles_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          activated_at: string | null
          avatar_url: string | null
          created_at: string
          email: string
          athlete_number: string | null
          registration_group: string | null
          full_name_ar: string | null
          full_name_en: string | null
          gender: string | null
          id: string
          invited_at: string | null
          kunya: string | null
          must_change_password: boolean
          phone: string | null
          project_start_date: string | null
          updated_at: string
        }
        Insert: {
          activated_at?: string | null
          avatar_url?: string | null
          created_at?: string
          email: string
          athlete_number?: string | null
          registration_group?: string | null
          full_name_ar?: string | null
          full_name_en?: string | null
          gender?: string | null
          id: string
          invited_at?: string | null
          kunya?: string | null
          must_change_password?: boolean
          phone?: string | null
          project_start_date?: string | null
          updated_at?: string
        }
        Update: {
          activated_at?: string | null
          avatar_url?: string | null
          created_at?: string
          email?: string
          athlete_number?: string | null
          registration_group?: string | null
          full_name_ar?: string | null
          full_name_en?: string | null
          gender?: string | null
          id?: string
          invited_at?: string | null
          kunya?: string | null
          must_change_password?: boolean
          phone?: string | null
          project_start_date?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth_key: string
          created_at: string
          endpoint: string
          id: string
          last_used_at: string
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        Insert: {
          auth_key: string
          created_at?: string
          endpoint: string
          id?: string
          last_used_at?: string
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth_key?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_used_at?: string
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      signup_allowed_domains: {
        Row: {
          created_at: string
          domain: string
        }
        Insert: {
          created_at?: string
          domain: string
        }
        Update: {
          created_at?: string
          domain?: string
        }
        Relationships: []
      }
      sports: {
        Row: {
          created_at: string
          icon: string
          id: string
          key: string
          name_ar: string
          name_en: string
          sort_order: number
        }
        Insert: {
          created_at?: string
          icon?: string
          id?: string
          key: string
          name_ar: string
          name_en: string
          sort_order?: number
        }
        Update: {
          created_at?: string
          icon?: string
          id?: string
          key?: string
          name_ar?: string
          name_en?: string
          sort_order?: number
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      team_invites: {
        Row: {
          created_at: string
          id: string
          invited_by: string
          message: string | null
          player_id: string
          requested_position: string | null
          requested_role: string
          responded_at: string | null
          response_reason: string | null
          status: string
          team_id: string
          tournament_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          invited_by: string
          message?: string | null
          player_id: string
          requested_position?: string | null
          requested_role?: string
          responded_at?: string | null
          response_reason?: string | null
          status?: string
          team_id: string
          tournament_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_by?: string
          message?: string | null
          player_id?: string
          requested_position?: string | null
          requested_role?: string
          responded_at?: string | null
          response_reason?: string | null
          status?: string
          team_id?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_invites_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_invites_team_ownership_fkey"
            columns: ["team_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "team_invites_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_invites_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_awards: {
        Row: {
          award_type: string
          created_at: string
          id: string
          label_ar: string | null
          label_en: string | null
          note: string | null
          rank: number | null
          team_id: string | null
          tournament_id: string
          user_id: string | null
        }
        Insert: {
          award_type: string
          created_at?: string
          id?: string
          label_ar?: string | null
          label_en?: string | null
          note?: string | null
          rank?: number | null
          team_id?: string | null
          tournament_id: string
          user_id?: string | null
        }
        Update: {
          award_type?: string
          created_at?: string
          id?: string
          label_ar?: string | null
          label_en?: string | null
          note?: string | null
          rank?: number | null
          team_id?: string | null
          tournament_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tournament_awards_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_awards_team_ownership_fkey"
            columns: ["team_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_awards_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_awards_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_group_teams: {
        Row: {
          group_id: string
          id: string
          team_id: string
        }
        Insert: {
          group_id: string
          id?: string
          team_id: string
        }
        Update: {
          group_id?: string
          id?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_group_teams_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "tournament_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_group_teams_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_groups: {
        Row: {
          created_at: string
          id: string
          name: string
          sort_order: number
          tournament_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          sort_order?: number
          tournament_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          sort_order?: number
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_groups_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_groups_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_matches: {
        Row: {
          away_sets: number | null
          best_of: number | null
          completed_at: string | null
          created_at: string
          current_period: string | null
          fixture_draw_id: string | null
          fixture_key: string | null
          group_id: string | null
          home_sets: number | null
          id: string
          is_live: boolean
          leg: number
          match_order: number
          match_stats: Json
          minute: number | null
          mvp_participant_id: string | null
          notes: string | null
          participant_a_id: string | null
          participant_a_type: string
          participant_b_id: string | null
          result_payload: Json | null
          result_revision: number
          round: number
          scheduled_at: string | null
          scheduled_end_at: string | null
          scheduled_time: string | null
          score_a: string | null
          score_b: string | null
          sets: Json
          source_a_match_id: string | null
          source_b_match_id: string | null
          sport_id: string | null
          stage: string
          status: string
          status_reason: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          venue_lat: number | null
          venue_lng: number | null
          version: number
          winner_id: string | null
        }
        Insert: {
          away_sets?: number | null
          best_of?: number | null
          completed_at?: string | null
          created_at?: string
          current_period?: string | null
          fixture_draw_id?: string | null
          fixture_key?: string | null
          group_id?: string | null
          home_sets?: number | null
          id?: string
          is_live?: boolean
          leg?: number
          match_order?: number
          match_stats?: Json
          minute?: number | null
          mvp_participant_id?: string | null
          notes?: string | null
          participant_a_id?: string | null
          participant_a_type?: string
          participant_b_id?: string | null
          result_payload?: Json | null
          result_revision?: number
          round?: number
          scheduled_at?: string | null
          scheduled_end_at?: string | null
          scheduled_time?: string | null
          score_a?: string | null
          score_b?: string | null
          sets?: Json
          source_a_match_id?: string | null
          source_b_match_id?: string | null
          sport_id?: string | null
          stage?: string
          status?: string
          status_reason?: string | null
          tournament_id: string
          venue?: string | null
          venue_address?: string | null
          venue_lat?: number | null
          venue_lng?: number | null
          version?: number
          winner_id?: string | null
        }
        Update: {
          away_sets?: number | null
          best_of?: number | null
          completed_at?: string | null
          created_at?: string
          current_period?: string | null
          fixture_draw_id?: string | null
          fixture_key?: string | null
          group_id?: string | null
          home_sets?: number | null
          id?: string
          is_live?: boolean
          leg?: number
          match_order?: number
          match_stats?: Json
          minute?: number | null
          mvp_participant_id?: string | null
          notes?: string | null
          participant_a_id?: string | null
          participant_a_type?: string
          participant_b_id?: string | null
          result_payload?: Json | null
          result_revision?: number
          round?: number
          scheduled_at?: string | null
          scheduled_end_at?: string | null
          scheduled_time?: string | null
          score_a?: string | null
          score_b?: string | null
          sets?: Json
          source_a_match_id?: string | null
          source_b_match_id?: string | null
          sport_id?: string | null
          stage?: string
          status?: string
          status_reason?: string | null
          tournament_id?: string
          venue?: string | null
          venue_address?: string | null
          venue_lat?: number | null
          venue_lng?: number | null
          version?: number
          winner_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tournament_matches_fixture_draw_ownership_fkey"
            columns: ["fixture_draw_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "fixture_draws"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_matches_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "tournament_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_group_ownership_fkey"
            columns: ["group_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_groups"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_matches_mvp_participant_id_fkey"
            columns: ["mvp_participant_id"]
            isOneToOne: false
            referencedRelation: "tournament_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_participant_a_id_fkey"
            columns: ["participant_a_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_participant_b_id_fkey"
            columns: ["participant_b_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_source_a_ownership_fkey"
            columns: ["source_a_match_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_matches"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_matches_source_b_ownership_fkey"
            columns: ["source_b_match_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_matches"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_matches_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_team_a_ownership_fkey"
            columns: ["participant_a_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_matches_team_b_ownership_fkey"
            columns: ["participant_b_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_matches_winner_ownership_fkey"
            columns: ["winner_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id", "tournament_id"]
          },
        ]
      }
      tournament_participants: {
        Row: {
          id: string
          is_free_agent: boolean
          position: string | null
          registered_at: string
          team_id: string | null
          team_role: string | null
          tournament_id: string
          user_id: string
        }
        Insert: {
          id?: string
          is_free_agent?: boolean
          position?: string | null
          registered_at?: string
          team_id?: string | null
          team_role?: string | null
          tournament_id: string
          user_id: string
        }
        Update: {
          id?: string
          is_free_agent?: boolean
          position?: string | null
          registered_at?: string
          team_id?: string | null
          team_role?: string | null
          tournament_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_participants_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_participants_team_ownership_fkey"
            columns: ["team_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_participants_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_participants_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_rankings: {
        Row: {
          acted_by: string | null
          created_at: string
          id: string
          metrics: Json
          rank: number
          resolution_reason: string | null
          revision: number
          team_id: string
          tournament_id: string
        }
        Insert: {
          acted_by?: string | null
          created_at?: string
          id?: string
          metrics: Json
          rank: number
          resolution_reason?: string | null
          revision: number
          team_id: string
          tournament_id: string
        }
        Update: {
          acted_by?: string | null
          created_at?: string
          id?: string
          metrics?: Json
          rank?: number
          resolution_reason?: string | null
          revision?: number
          team_id?: string
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_rankings_team_ownership_fkey"
            columns: ["team_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_rankings_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_rankings_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_registrations: {
        Row: {
          id: string
          registered_at: string
          schedule_item_id: string
          user_id: string
        }
        Insert: {
          id?: string
          registered_at?: string
          schedule_item_id: string
          user_id: string
        }
        Update: {
          id?: string
          registered_at?: string
          schedule_item_id?: string
          user_id?: string
        }
        Relationships: []
      }
      tournament_results: {
        Row: {
          created_at: string
          id: string
          participant_id: string | null
          participant_type: string
          placement: number
          score: string | null
          tournament_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          participant_id?: string | null
          participant_type?: string
          placement: number
          score?: string | null
          tournament_id: string
        }
        Update: {
          created_at?: string
          id?: string
          participant_id?: string | null
          participant_type?: string
          placement?: number
          score?: string | null
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_results_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_results_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_roster_reservations: {
        Row: {
          created_at: string
          id: string
          invited_guest_id: string
          link_error_code: string | null
          link_status: string
          position: string | null
          selected_by_user_id: string
          team_id: string
          team_role: string
          tournament_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          invited_guest_id: string
          link_error_code?: string | null
          link_status?: string
          position?: string | null
          selected_by_user_id: string
          team_id: string
          team_role: string
          tournament_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_guest_id?: string
          link_error_code?: string | null
          link_status?: string
          position?: string | null
          selected_by_user_id?: string
          team_id?: string
          team_role?: string
          tournament_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_roster_reservations_invited_guest_id_fkey"
            columns: ["invited_guest_id"]
            isOneToOne: false
            referencedRelation: "invited_guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_roster_reservations_selected_by_user_id_fkey"
            columns: ["selected_by_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_roster_reservations_selected_by_user_id_fkey"
            columns: ["selected_by_user_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_roster_reservations_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "tournament_teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_roster_reservations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_roster_reservations_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_team_history: {
        Row: {
          created_at: string
          final_rank: number
          id: string
          season_year: number
          sport_id: string | null
          team_name: string
        }
        Insert: {
          created_at?: string
          final_rank: number
          id?: string
          season_year: number
          sport_id?: string | null
          team_name: string
        }
        Update: {
          created_at?: string
          final_rank?: number
          id?: string
          season_year?: number
          sport_id?: string | null
          team_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_team_history_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_teams: {
        Row: {
          captain_user_id: string | null
          created_at: string
          crest_url: string | null
          club_code: string | null
          entry_kind: string
          id: string
          is_locked: boolean
          name: string
          owner_user_id: string
          pot: number | null
          seed: number | null
          tournament_id: string
          version: number
        }
        Insert: {
          captain_user_id?: string | null
          created_at?: string
          crest_url?: string | null
          club_code?: string | null
          entry_kind?: string
          id?: string
          is_locked?: boolean
          name: string
          owner_user_id: string
          pot?: number | null
          seed?: number | null
          tournament_id: string
          version?: number
        }
        Update: {
          captain_user_id?: string | null
          created_at?: string
          crest_url?: string | null
          club_code?: string | null
          entry_kind?: string
          id?: string
          is_locked?: boolean
          name?: string
          owner_user_id?: string
          pot?: number | null
          seed?: number | null
          tournament_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "tournament_teams_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_teams_owner_user_id_fkey"
            columns: ["owner_user_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_teams_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_teams_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      tournament_tiebreak_resolutions: {
        Row: {
          acted_by: string | null
          created_at: string
          group_id: string | null
          id: string
          ordered_team_ids: string[]
          reason: string
          resolution_revision: number
          stage: string
          standings_revision: string
          superseded_at: string | null
          tournament_id: string
        }
        Insert: {
          acted_by?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          ordered_team_ids: string[]
          reason: string
          resolution_revision: number
          stage: string
          standings_revision: string
          superseded_at?: string | null
          tournament_id: string
        }
        Update: {
          acted_by?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          ordered_team_ids?: string[]
          reason?: string
          resolution_revision?: number
          stage?: string
          standings_revision?: string
          superseded_at?: string | null
          tournament_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tournament_tiebreak_group_ownership_fkey"
            columns: ["group_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_groups"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "tournament_tiebreak_resolutions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tournament_tiebreak_resolutions_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      tournaments: {
        Row: {
          allow_free_agent: boolean
          banner_url: string | null
          cover_emoji: string | null
          created_at: string
          default_venue: string | null
          default_venue_address: string | null
          default_venue_lat: number | null
          default_venue_lng: number | null
          description_ar: string | null
          description_en: string | null
          ends_on: string | null
          fixture_revision: number
          fixtures_published_at: string | null
          format: Database["public"]["Enums"]["tournament_format"]
          format_meta: Json
          gender_division: string
          id: string
          max_teams: number | null
          name_ar: string | null
          name_en: string | null
          prize_1st_ar: string | null
          prize_1st_en: string | null
          prize_2nd_ar: string | null
          prize_2nd_en: string | null
          prize_3rd_ar: string | null
          prize_3rd_en: string | null
          prize_pool_ar: string | null
          prize_pool_en: string | null
          prizes_ar: string | null
          prizes_en: string | null
          ranking_revision: number
          registration_deadline: string | null
          registration_open: boolean
          registration_policy: string
          roster_locked: boolean
          rules_ar: string | null
          rules_code: string
          rules_en: string | null
          rules_version: number
          schedule_item_id: string | null
          season_year: number
          sport_id: string | null
          squad_max: number | null
          squad_min: number | null
          starts_on: string | null
          status: Database["public"]["Enums"]["tournament_status"]
          team_size: number | null
          version: number
        }
        Insert: {
          allow_free_agent?: boolean
          banner_url?: string | null
          cover_emoji?: string | null
          created_at?: string
          default_venue?: string | null
          default_venue_address?: string | null
          default_venue_lat?: number | null
          default_venue_lng?: number | null
          description_ar?: string | null
          description_en?: string | null
          ends_on?: string | null
          fixture_revision?: number
          fixtures_published_at?: string | null
          format?: Database["public"]["Enums"]["tournament_format"]
          format_meta?: Json
          gender_division: string
          id?: string
          max_teams?: number | null
          name_ar?: string | null
          name_en?: string | null
          prize_1st_ar?: string | null
          prize_1st_en?: string | null
          prize_2nd_ar?: string | null
          prize_2nd_en?: string | null
          prize_3rd_ar?: string | null
          prize_3rd_en?: string | null
          prize_pool_ar?: string | null
          prize_pool_en?: string | null
          prizes_ar?: string | null
          prizes_en?: string | null
          ranking_revision?: number
          registration_deadline?: string | null
          registration_open?: boolean
          registration_policy: string
          roster_locked?: boolean
          rules_ar?: string | null
          rules_code?: string
          rules_en?: string | null
          rules_version?: number
          schedule_item_id?: string | null
          season_year: number
          sport_id?: string | null
          squad_max?: number | null
          squad_min?: number | null
          starts_on?: string | null
          status?: Database["public"]["Enums"]["tournament_status"]
          team_size?: number | null
          version?: number
        }
        Update: {
          allow_free_agent?: boolean
          banner_url?: string | null
          cover_emoji?: string | null
          created_at?: string
          default_venue?: string | null
          default_venue_address?: string | null
          default_venue_lat?: number | null
          default_venue_lng?: number | null
          description_ar?: string | null
          description_en?: string | null
          ends_on?: string | null
          fixture_revision?: number
          fixtures_published_at?: string | null
          format?: Database["public"]["Enums"]["tournament_format"]
          format_meta?: Json
          gender_division?: string
          id?: string
          max_teams?: number | null
          name_ar?: string | null
          name_en?: string | null
          prize_1st_ar?: string | null
          prize_1st_en?: string | null
          prize_2nd_ar?: string | null
          prize_2nd_en?: string | null
          prize_3rd_ar?: string | null
          prize_3rd_en?: string | null
          prize_pool_ar?: string | null
          prize_pool_en?: string | null
          prizes_ar?: string | null
          prizes_en?: string | null
          ranking_revision?: number
          registration_deadline?: string | null
          registration_open?: boolean
          registration_policy?: string
          roster_locked?: boolean
          rules_ar?: string | null
          rules_code?: string
          rules_en?: string | null
          rules_version?: number
          schedule_item_id?: string | null
          season_year?: number
          sport_id?: string | null
          squad_max?: number | null
          squad_min?: number | null
          starts_on?: string | null
          status?: Database["public"]["Enums"]["tournament_status"]
          team_size?: number | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "tournaments_sport_id_fkey"
            columns: ["sport_id"]
            isOneToOne: false
            referencedRelation: "sports"
            referencedColumns: ["id"]
          },
        ]
      }
      match_photos: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          storage_path: string
          tournament_id: string | null
          user_id: string
        }
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          storage_path: string
          tournament_id?: string | null
          user_id: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          storage_path?: string
          tournament_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "match_photos_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "match_photos_tournament_id_fkey"
            columns: ["tournament_id"]
            isOneToOne: false
            referencedRelation: "tournaments_overview"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      profiles_public: {
        Row: {
          avatar_url: string | null
          full_name_ar: string | null
          full_name_en: string | null
          id: string | null
          kunya: string | null
        }
        Insert: {
          avatar_url?: string | null
          full_name_ar?: string | null
          full_name_en?: string | null
          id?: string | null
          kunya?: string | null
        }
        Update: {
          avatar_url?: string | null
          full_name_ar?: string | null
          full_name_en?: string | null
          id?: string | null
          kunya?: string | null
        }
        Relationships: []
      }
      published_match_lineups: {
        Row: {
          avatar_url: string | null
          display_name_ar: string | null
          display_name_en: string | null
          id: string | null
          is_captain: boolean | null
          match_id: string | null
          participant_id: string | null
          position: string | null
          published_at: string | null
          role: string | null
          shirt_number: number | null
          team_id: string | null
          tournament_id: string | null
          user_id: string | null
          version: number | null
        }
        Relationships: [
          {
            foreignKeyName: "match_lineups_participant_ownership_fkey"
            columns: ["participant_id", "tournament_id"]
            isOneToOne: false
            referencedRelation: "tournament_participants"
            referencedColumns: ["id", "tournament_id"]
          },
          {
            foreignKeyName: "match_lineups_publication_fkey"
            columns: ["match_id", "tournament_id", "team_id"]
            isOneToOne: false
            referencedRelation: "match_lineup_publications"
            referencedColumns: ["match_id", "tournament_id", "team_id"]
          },
        ]
      }
      roster_directory: {
        Row: {
          athlete_number: string | null
          full_name_ar: string | null
          full_name_en: string | null
        }
        Insert: {
          athlete_number?: string | null
          full_name_ar?: string | null
          full_name_en?: string | null
        }
        Update: {
          athlete_number?: string | null
          full_name_ar?: string | null
          full_name_en?: string | null
        }
        Relationships: []
      }
      tournaments_overview: {
        Row: {
          id: string | null
          live_match_count: number | null
          team_count: number | null
        }
        Insert: {
          id?: string | null
          live_match_count?: never
          team_count?: never
        }
        Update: {
          id?: string | null
          live_match_count?: never
          team_count?: never
        }
        Relationships: []
      }
    }
    Functions: {
      _next_pow2: { Args: { n: number }; Returns: number }
      abort_password_completion: {
        Args: {
          p_completion_id: string
          p_completion_key: string
          p_cycle_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      accept_team_invite: {
        Args: { p_invite_id: string }
        Returns: {
          id: string
          is_free_agent: boolean
          position: string | null
          registered_at: string
          team_id: string | null
          team_role: string | null
          tournament_id: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tournament_participants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      activate_temporary_password_change: {
        Args: { p_attempt_id: string; p_cycle_id: string; p_user_id: string }
        Returns: boolean
      }
      add_latecomers_to_bracket: {
        Args: { p_tournament_id: string }
        Returns: number
      }
      admin_assign_free_agents: {
        Args: {
          p_expected_version: number
          p_random_seed: string
          p_tournament_id: string
        }
        Returns: number
      }
      admin_batch_update_match_logistics: {
        Args: { p_tournament_id: string; p_updates: Json }
        Returns: {
          away_sets: number | null
          best_of: number | null
          completed_at: string | null
          created_at: string
          current_period: string | null
          fixture_draw_id: string | null
          fixture_key: string | null
          group_id: string | null
          home_sets: number | null
          id: string
          is_live: boolean
          leg: number
          match_order: number
          match_stats: Json
          minute: number | null
          mvp_participant_id: string | null
          notes: string | null
          participant_a_id: string | null
          participant_a_type: string
          participant_b_id: string | null
          result_payload: Json | null
          result_revision: number
          round: number
          scheduled_at: string | null
          scheduled_end_at: string | null
          scheduled_time: string | null
          score_a: string | null
          score_b: string | null
          sets: Json
          source_a_match_id: string | null
          source_b_match_id: string | null
          sport_id: string | null
          stage: string
          status: string
          status_reason: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          venue_lat: number | null
          venue_lng: number | null
          version: number
          winner_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "tournament_matches"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_correct_match_result: {
        Args: {
          p_expected_version: number
          p_match_id: string
          p_reason: string
          p_result_payload: Json
        }
        Returns: {
          away_sets: number | null
          best_of: number | null
          completed_at: string | null
          created_at: string
          current_period: string | null
          fixture_draw_id: string | null
          fixture_key: string | null
          group_id: string | null
          home_sets: number | null
          id: string
          is_live: boolean
          leg: number
          match_order: number
          match_stats: Json
          minute: number | null
          mvp_participant_id: string | null
          notes: string | null
          participant_a_id: string | null
          participant_a_type: string
          participant_b_id: string | null
          result_payload: Json | null
          result_revision: number
          round: number
          scheduled_at: string | null
          scheduled_end_at: string | null
          scheduled_time: string | null
          score_a: string | null
          score_b: string | null
          sets: Json
          source_a_match_id: string | null
          source_b_match_id: string | null
          sport_id: string | null
          stage: string
          status: string
          status_reason: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          venue_lat: number | null
          venue_lng: number | null
          version: number
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tournament_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_create_match: {
        Args: {
          p_expected_tournament_version: number
          p_group_id: string
          p_match_order: number
          p_participant_a_id: string
          p_participant_b_id: string
          p_round: number
          p_stage: string
          p_tournament_id: string
        }
        Returns: {
          away_sets: number | null
          best_of: number | null
          completed_at: string | null
          created_at: string
          current_period: string | null
          fixture_draw_id: string | null
          fixture_key: string | null
          group_id: string | null
          home_sets: number | null
          id: string
          is_live: boolean
          leg: number
          match_order: number
          match_stats: Json
          minute: number | null
          mvp_participant_id: string | null
          notes: string | null
          participant_a_id: string | null
          participant_a_type: string
          participant_b_id: string | null
          result_payload: Json | null
          result_revision: number
          round: number
          scheduled_at: string | null
          scheduled_end_at: string | null
          scheduled_time: string | null
          score_a: string | null
          score_b: string | null
          sets: Json
          source_a_match_id: string | null
          source_b_match_id: string | null
          sport_id: string | null
          stage: string
          status: string
          status_reason: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          venue_lat: number | null
          venue_lng: number | null
          version: number
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tournament_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_create_tournament: {
        Args: { p_format_meta: Json; p_rules_code: string; p_tournament: Json }
        Returns: {
          allow_free_agent: boolean
          banner_url: string | null
          cover_emoji: string | null
          created_at: string
          default_venue: string | null
          default_venue_address: string | null
          default_venue_lat: number | null
          default_venue_lng: number | null
          description_ar: string | null
          description_en: string | null
          ends_on: string | null
          fixture_revision: number
          fixtures_published_at: string | null
          format: Database["public"]["Enums"]["tournament_format"]
          format_meta: Json
          gender_division: string
          id: string
          max_teams: number | null
          name_ar: string | null
          name_en: string | null
          prize_1st_ar: string | null
          prize_1st_en: string | null
          prize_2nd_ar: string | null
          prize_2nd_en: string | null
          prize_3rd_ar: string | null
          prize_3rd_en: string | null
          prize_pool_ar: string | null
          prize_pool_en: string | null
          prizes_ar: string | null
          prizes_en: string | null
          ranking_revision: number
          registration_deadline: string | null
          registration_open: boolean
          registration_policy: string
          roster_locked: boolean
          rules_ar: string | null
          rules_code: string
          rules_en: string | null
          rules_version: number
          schedule_item_id: string | null
          season_year: number
          sport_id: string | null
          squad_max: number | null
          squad_min: number | null
          starts_on: string | null
          status: Database["public"]["Enums"]["tournament_status"]
          team_size: number | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tournaments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_delete_match_event: {
        Args: {
          p_event_id: string
          p_expected_version: number
          p_match_id: string
        }
        Returns: undefined
      }
      admin_delete_unplayed_match: {
        Args: { p_expected_version: number; p_match_id: string }
        Returns: undefined
      }
      admin_finalize_tournament: {
        Args: {
          p_expected_version: number
          p_reason: string
          p_tournament_id: string
        }
        Returns: {
          allow_free_agent: boolean
          banner_url: string | null
          cover_emoji: string | null
          created_at: string
          default_venue: string | null
          default_venue_address: string | null
          default_venue_lat: number | null
          default_venue_lng: number | null
          description_ar: string | null
          description_en: string | null
          ends_on: string | null
          fixture_revision: number
          fixtures_published_at: string | null
          format: Database["public"]["Enums"]["tournament_format"]
          format_meta: Json
          gender_division: string
          id: string
          max_teams: number | null
          name_ar: string | null
          name_en: string | null
          prize_1st_ar: string | null
          prize_1st_en: string | null
          prize_2nd_ar: string | null
          prize_2nd_en: string | null
          prize_3rd_ar: string | null
          prize_3rd_en: string | null
          prize_pool_ar: string | null
          prize_pool_en: string | null
          prizes_ar: string | null
          prizes_en: string | null
          ranking_revision: number
          registration_deadline: string | null
          registration_open: boolean
          registration_policy: string
          roster_locked: boolean
          rules_ar: string | null
          rules_code: string
          rules_en: string | null
          rules_version: number
          schedule_item_id: string | null
          season_year: number
          sport_id: string | null
          squad_max: number | null
          squad_min: number | null
          starts_on: string | null
          status: Database["public"]["Enums"]["tournament_status"]
          team_size: number | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tournaments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_form_free_agent_teams: {
        Args: {
          p_captain_user_ids: string[]
          p_expected_version: number
          p_random_seed: string
          p_tournament_id: string
        }
        Returns: Json
      }
      admin_generate_bowling_heats: {
        Args: {
          p_expected_version: number
          p_random_seed?: string
          p_tournament_id: string
        }
        Returns: Json
      }
      admin_import_athlete_batch: {
        Args: { p_batch_id: string; p_rows: Json }
        Returns: {
          applied_count: number
          replayed: boolean
        }[]
      }
      admin_list_profiles: {
        Args: never
        Returns: {
          activated_at: string | null
          avatar_url: string | null
          created_at: string
          email: string
          athlete_number: string | null
          registration_group: string | null
          full_name_ar: string | null
          full_name_en: string | null
          gender: string | null
          id: string
          invited_at: string | null
          kunya: string | null
          must_change_password: boolean
          phone: string | null
          project_start_date: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_list_roster: {
        Args: never
        Returns: {
          activated_at: string
          created_at: string
          email: string
          athlete_number: string
          full_name_ar: string
          full_name_en: string
          gender: string
          id: string
          phone: string
          updated_at: string
        }[]
      }
      admin_list_roster_page: {
        Args: {
          p_activation?: string
          p_after_activation_rank?: number
          p_after_id?: string
          p_after_sort_key?: string
          p_gender?: string
          p_limit?: number
          p_search?: string
        }
        Returns: {
          activated_at: string
          created_at: string
          cursor_activation_rank: number
          cursor_sort_key: string
          email: string
          athlete_number: string
          full_name_ar: string
          full_name_en: string
          gender: string
          id: string
          phone: string
          updated_at: string
        }[]
      }
      admin_lock_rosters: {
        Args: {
          p_expected_version: number
          p_locked: boolean
          p_tournament_id: string
        }
        Returns: {
          allow_free_agent: boolean
          banner_url: string | null
          cover_emoji: string | null
          created_at: string
          default_venue: string | null
          default_venue_address: string | null
          default_venue_lat: number | null
          default_venue_lng: number | null
          description_ar: string | null
          description_en: string | null
          ends_on: string | null
          fixture_revision: number
          fixtures_published_at: string | null
          format: Database["public"]["Enums"]["tournament_format"]
          format_meta: Json
          gender_division: string
          id: string
          max_teams: number | null
          name_ar: string | null
          name_en: string | null
          prize_1st_ar: string | null
          prize_1st_en: string | null
          prize_2nd_ar: string | null
          prize_2nd_en: string | null
          prize_3rd_ar: string | null
          prize_3rd_en: string | null
          prize_pool_ar: string | null
          prize_pool_en: string | null
          prizes_ar: string | null
          prizes_en: string | null
          ranking_revision: number
          registration_deadline: string | null
          registration_open: boolean
          registration_policy: string
          roster_locked: boolean
          rules_ar: string | null
          rules_code: string
          rules_en: string | null
          rules_version: number
          schedule_item_id: string | null
          season_year: number
          sport_id: string | null
          squad_max: number | null
          squad_min: number | null
          starts_on: string | null
          status: Database["public"]["Enums"]["tournament_status"]
          team_size: number | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tournaments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_preview_fixtures: {
        Args: {
          p_idempotency_key: string
          p_manual_manifest?: Json
          p_random_seed: string
          p_stage: string
          p_tournament_id: string
        }
        Returns: {
          algorithm_version: string
          created_at: string
          created_by: string | null
          fairness_summary: Json
          fixture_manifest: Json
          id: string
          idempotency_key: string
          published_at: string | null
          random_seed: string
          revision: number
          source_standings_revision: string | null
          status: string
          superseded_at: string | null
          superseded_by: string | null
          superseded_code: string | null
          superseded_reason: string | null
          team_snapshot_hash: string
          tournament_id: string
        }
        SetofOptions: {
          from: "*"
          to: "fixture_draws"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_preview_free_agent_formation: {
        Args: { p_captain_user_ids: string[]; p_tournament_id: string }
        Returns: Json
      }
      admin_publish_fixture_draw: {
        Args: {
          p_expected_tournament_version: number
          p_fixture_draw_id: string
        }
        Returns: number
      }
      admin_publish_fixture_draw_scheduled: {
        Args: {
          p_expected_tournament_version: number
          p_fixture_draw_id: string
        }
        Returns: number
      }
      admin_publish_match_lineup: {
        Args: {
          p_entries: Json
          p_expected_version: number
          p_match_id: string
          p_team_id: string
        }
        Returns: {
          created_at: string
          id: string
          match_id: string
          published_at: string
          published_by: string | null
          team_id: string
          tournament_id: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "match_lineup_publications"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_remove_registration: {
        Args: {
          p_participant_id: string
          p_reason: string
          p_tournament_id: string
        }
        Returns: undefined
      }
      admin_reset_unstarted_fixtures: {
        Args: {
          p_expected_version: number
          p_reason: string
          p_stage: string
          p_tournament_id: string
        }
        Returns: number
      }
      admin_resolve_tiebreak: {
        Args: {
          p_expected_version: number
          p_group_id: string
          p_ordered_team_ids: string[]
          p_reason: string
          p_stage: string
          p_standings_revision: string
          p_tournament_id: string
        }
        Returns: {
          acted_by: string | null
          created_at: string
          group_id: string | null
          id: string
          ordered_team_ids: string[]
          reason: string
          resolution_revision: number
          stage: string
          standings_revision: string
          superseded_at: string | null
          tournament_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "tournament_tiebreak_resolutions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_rollback_match_result: {
        Args: {
          p_expected_version: number
          p_match_id: string
          p_reason: string
        }
        Returns: {
          away_sets: number | null
          best_of: number | null
          completed_at: string | null
          created_at: string
          current_period: string | null
          fixture_draw_id: string | null
          fixture_key: string | null
          group_id: string | null
          home_sets: number | null
          id: string
          is_live: boolean
          leg: number
          match_order: number
          match_stats: Json
          minute: number | null
          mvp_participant_id: string | null
          notes: string | null
          participant_a_id: string | null
          participant_a_type: string
          participant_b_id: string | null
          result_payload: Json | null
          result_revision: number
          round: number
          scheduled_at: string | null
          scheduled_end_at: string | null
          scheduled_time: string | null
          score_a: string | null
          score_b: string | null
          sets: Json
          source_a_match_id: string | null
          source_b_match_id: string | null
          sport_id: string | null
          stage: string
          status: string
          status_reason: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          venue_lat: number | null
          venue_lng: number | null
          version: number
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tournament_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_roster_counts: {
        Args: { p_activation?: string; p_search?: string }
        Returns: Json
      }
      admin_save_draft_logistics: {
        Args: {
          p_expected_version: number
          p_fixture_draw_id: string
          p_fixture_key: string
          p_notes: string
          p_scheduled_at: string
          p_venue: string
          p_venue_address: string
        }
        Returns: {
          fixture_draw_id: string
          fixture_key: string
          id: string
          notes: string | null
          scheduled_at: string | null
          updated_at: string
          updated_by: string | null
          venue: string | null
          venue_address: string | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "fixture_draw_logistics"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_set_draft_match_logistics: {
        Args: {
          p_fixture_draw_id: string
          p_fixture_key: string
          p_notes: string
          p_scheduled_at: string
          p_venue: string
          p_venue_address: string
        }
        Returns: {
          fixture_draw_id: string
          fixture_key: string
          id: string
          notes: string | null
          scheduled_at: string | null
          updated_at: string
          updated_by: string | null
          venue: string | null
          venue_address: string | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "fixture_draw_logistics"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_set_groups: {
        Args: {
          p_expected_version: number
          p_groups: Json
          p_tournament_id: string
        }
        Returns: {
          created_at: string
          id: string
          name: string
          sort_order: number
          tournament_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "tournament_groups"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_set_person_gender: {
        Args: {
          p_expected_updated_at: string
          p_gender: string
          p_profile_id: string
        }
        Returns: {
          gender: string
          id: string
          updated_at: string
        }[]
      }
      admin_set_rankings: {
        Args: {
          p_expected_version: number
          p_rankings: Json
          p_reason: string
          p_tournament_id: string
        }
        Returns: {
          acted_by: string | null
          created_at: string
          id: string
          metrics: Json
          rank: number
          resolution_reason: string | null
          revision: number
          team_id: string
          tournament_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "tournament_rankings"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_set_registration_state: {
        Args: {
          p_expected_version: number
          p_registration_deadline: string
          p_registration_open: boolean
          p_tournament_id: string
        }
        Returns: {
          allow_free_agent: boolean
          banner_url: string | null
          cover_emoji: string | null
          created_at: string
          default_venue: string | null
          default_venue_address: string | null
          default_venue_lat: number | null
          default_venue_lng: number | null
          description_ar: string | null
          description_en: string | null
          ends_on: string | null
          fixture_revision: number
          fixtures_published_at: string | null
          format: Database["public"]["Enums"]["tournament_format"]
          format_meta: Json
          gender_division: string
          id: string
          max_teams: number | null
          name_ar: string | null
          name_en: string | null
          prize_1st_ar: string | null
          prize_1st_en: string | null
          prize_2nd_ar: string | null
          prize_2nd_en: string | null
          prize_3rd_ar: string | null
          prize_3rd_en: string | null
          prize_pool_ar: string | null
          prize_pool_en: string | null
          prizes_ar: string | null
          prizes_en: string | null
          ranking_revision: number
          registration_deadline: string | null
          registration_open: boolean
          registration_policy: string
          roster_locked: boolean
          rules_ar: string | null
          rules_code: string
          rules_en: string | null
          rules_version: number
          schedule_item_id: string | null
          season_year: number
          sport_id: string | null
          squad_max: number | null
          squad_min: number | null
          starts_on: string | null
          status: Database["public"]["Enums"]["tournament_status"]
          team_size: number | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tournaments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_set_team_pots: {
        Args: {
          p_assignments: Json
          p_expected_version: number
          p_tournament_id: string
        }
        Returns: {
          captain_user_id: string | null
          created_at: string
          crest_url: string | null
          club_code: string | null
          entry_kind: string
          id: string
          is_locked: boolean
          name: string
          owner_user_id: string
          pot: number | null
          seed: number | null
          tournament_id: string
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "tournament_teams"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      admin_set_tournament_rules: {
        Args: {
          p_expected_version: number
          p_format_meta: Json
          p_rules_code: string
          p_tournament_id: string
        }
        Returns: {
          allow_free_agent: boolean
          banner_url: string | null
          cover_emoji: string | null
          created_at: string
          default_venue: string | null
          default_venue_address: string | null
          default_venue_lat: number | null
          default_venue_lng: number | null
          description_ar: string | null
          description_en: string | null
          ends_on: string | null
          fixture_revision: number
          fixtures_published_at: string | null
          format: Database["public"]["Enums"]["tournament_format"]
          format_meta: Json
          gender_division: string
          id: string
          max_teams: number | null
          name_ar: string | null
          name_en: string | null
          prize_1st_ar: string | null
          prize_1st_en: string | null
          prize_2nd_ar: string | null
          prize_2nd_en: string | null
          prize_3rd_ar: string | null
          prize_3rd_en: string | null
          prize_pool_ar: string | null
          prize_pool_en: string | null
          prizes_ar: string | null
          prizes_en: string | null
          ranking_revision: number
          registration_deadline: string | null
          registration_open: boolean
          registration_policy: string
          roster_locked: boolean
          rules_ar: string | null
          rules_code: string
          rules_en: string | null
          rules_version: number
          schedule_item_id: string | null
          season_year: number
          sport_id: string | null
          squad_max: number | null
          squad_min: number | null
          starts_on: string | null
          status: Database["public"]["Enums"]["tournament_status"]
          team_size: number | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tournaments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_start_tournament: {
        Args: { p_expected_version: number; p_tournament_id: string }
        Returns: {
          allow_free_agent: boolean
          banner_url: string | null
          cover_emoji: string | null
          created_at: string
          default_venue: string | null
          default_venue_address: string | null
          default_venue_lat: number | null
          default_venue_lng: number | null
          description_ar: string | null
          description_en: string | null
          ends_on: string | null
          fixture_revision: number
          fixtures_published_at: string | null
          format: Database["public"]["Enums"]["tournament_format"]
          format_meta: Json
          gender_division: string
          id: string
          max_teams: number | null
          name_ar: string | null
          name_en: string | null
          prize_1st_ar: string | null
          prize_1st_en: string | null
          prize_2nd_ar: string | null
          prize_2nd_en: string | null
          prize_3rd_ar: string | null
          prize_3rd_en: string | null
          prize_pool_ar: string | null
          prize_pool_en: string | null
          prizes_ar: string | null
          prizes_en: string | null
          ranking_revision: number
          registration_deadline: string | null
          registration_open: boolean
          registration_policy: string
          roster_locked: boolean
          rules_ar: string | null
          rules_code: string
          rules_en: string | null
          rules_version: number
          schedule_item_id: string | null
          season_year: number
          sport_id: string | null
          squad_max: number | null
          squad_min: number | null
          starts_on: string | null
          status: Database["public"]["Enums"]["tournament_status"]
          team_size: number | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tournaments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_submit_bowling_heat_result: {
        Args: {
          p_expected_version: number
          p_heat_id: string
          p_scores: Json
          p_tiebreak_note?: string
          p_winner_team_id: string
        }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          heat_order: number
          id: string
          round: number
          scheduled_at: string | null
          stage: string
          status: string
          tiebreak_note: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          version: number
          winner_team_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "bowling_heats"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_submit_match_result: {
        Args: {
          p_expected_version: number
          p_match_id: string
          p_result_payload: Json
        }
        Returns: {
          away_sets: number | null
          best_of: number | null
          completed_at: string | null
          created_at: string
          current_period: string | null
          fixture_draw_id: string | null
          fixture_key: string | null
          group_id: string | null
          home_sets: number | null
          id: string
          is_live: boolean
          leg: number
          match_order: number
          match_stats: Json
          minute: number | null
          mvp_participant_id: string | null
          notes: string | null
          participant_a_id: string | null
          participant_a_type: string
          participant_b_id: string | null
          result_payload: Json | null
          result_revision: number
          round: number
          scheduled_at: string | null
          scheduled_end_at: string | null
          scheduled_time: string | null
          score_a: string | null
          score_b: string | null
          sets: Json
          source_a_match_id: string | null
          source_b_match_id: string | null
          sport_id: string | null
          stage: string
          status: string
          status_reason: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          venue_lat: number | null
          venue_lng: number | null
          version: number
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tournament_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_submit_match_result_with_reason: {
        Args: {
          p_expected_version: number
          p_match_id: string
          p_reason: string
          p_result_payload: Json
        }
        Returns: {
          away_sets: number | null
          best_of: number | null
          completed_at: string | null
          created_at: string
          current_period: string | null
          fixture_draw_id: string | null
          fixture_key: string | null
          group_id: string | null
          home_sets: number | null
          id: string
          is_live: boolean
          leg: number
          match_order: number
          match_stats: Json
          minute: number | null
          mvp_participant_id: string | null
          notes: string | null
          participant_a_id: string | null
          participant_a_type: string
          participant_b_id: string | null
          result_payload: Json | null
          result_revision: number
          round: number
          scheduled_at: string | null
          scheduled_end_at: string | null
          scheduled_time: string | null
          score_a: string | null
          score_b: string | null
          sets: Json
          source_a_match_id: string | null
          source_b_match_id: string | null
          sport_id: string | null
          stage: string
          status: string
          status_reason: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          venue_lat: number | null
          venue_lng: number | null
          version: number
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tournament_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_transition_match: {
        Args: {
          p_current_minute: number
          p_current_period: string
          p_expected_version: number
          p_match_id: string
          p_reason: string
          p_to_status: string
        }
        Returns: {
          away_sets: number | null
          best_of: number | null
          completed_at: string | null
          created_at: string
          current_period: string | null
          fixture_draw_id: string | null
          fixture_key: string | null
          group_id: string | null
          home_sets: number | null
          id: string
          is_live: boolean
          leg: number
          match_order: number
          match_stats: Json
          minute: number | null
          mvp_participant_id: string | null
          notes: string | null
          participant_a_id: string | null
          participant_a_type: string
          participant_b_id: string | null
          result_payload: Json | null
          result_revision: number
          round: number
          scheduled_at: string | null
          scheduled_end_at: string | null
          scheduled_time: string | null
          score_a: string | null
          score_b: string | null
          sets: Json
          source_a_match_id: string | null
          source_b_match_id: string | null
          sport_id: string | null
          stage: string
          status: string
          status_reason: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          venue_lat: number | null
          venue_lng: number | null
          version: number
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tournament_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_update_bowling_heat_logistics: {
        Args: {
          p_expected_version: number
          p_heat_id: string
          p_scheduled_at: string
          p_venue: string
          p_venue_address: string
        }
        Returns: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          heat_order: number
          id: string
          round: number
          scheduled_at: string | null
          stage: string
          status: string
          tiebreak_note: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          version: number
          winner_team_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "bowling_heats"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_update_match_logistics: {
        Args: {
          p_expected_version: number
          p_match_id: string
          p_notes: string
          p_scheduled_at: string
          p_venue: string
          p_venue_address: string
          p_venue_lat: number
          p_venue_lng: number
        }
        Returns: {
          away_sets: number | null
          best_of: number | null
          completed_at: string | null
          created_at: string
          current_period: string | null
          fixture_draw_id: string | null
          fixture_key: string | null
          group_id: string | null
          home_sets: number | null
          id: string
          is_live: boolean
          leg: number
          match_order: number
          match_stats: Json
          minute: number | null
          mvp_participant_id: string | null
          notes: string | null
          participant_a_id: string | null
          participant_a_type: string
          participant_b_id: string | null
          result_payload: Json | null
          result_revision: number
          round: number
          scheduled_at: string | null
          scheduled_end_at: string | null
          scheduled_time: string | null
          score_a: string | null
          score_b: string | null
          sets: Json
          source_a_match_id: string | null
          source_b_match_id: string | null
          sport_id: string | null
          stage: string
          status: string
          status_reason: string | null
          tournament_id: string
          venue: string | null
          venue_address: string | null
          venue_lat: number | null
          venue_lng: number | null
          version: number
          winner_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "tournament_matches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_update_tournament_settings: {
        Args: {
          p_expected_version: number
          p_patch: Json
          p_tournament_id: string
        }
        Returns: {
          allow_free_agent: boolean
          banner_url: string | null
          cover_emoji: string | null
          created_at: string
          default_venue: string | null
          default_venue_address: string | null
          default_venue_lat: number | null
          default_venue_lng: number | null
          description_ar: string | null
          description_en: string | null
          ends_on: string | null
          fixture_revision: number
          fixtures_published_at: string | null
          format: Database["public"]["Enums"]["tournament_format"]
          format_meta: Json
          gender_division: string
          id: string
          max_teams: number | null
          name_ar: string | null
          name_en: string | null
          prize_1st_ar: string | null
          prize_1st_en: string | null
          prize_2nd_ar: string | null
          prize_2nd_en: string | null
          prize_3rd_ar: string | null
          prize_3rd_en: string | null
          prize_pool_ar: string | null
          prize_pool_en: string | null
          prizes_ar: string | null
          prizes_en: string | null
          ranking_revision: number
          registration_deadline: string | null
          registration_open: boolean
          registration_policy: string
          roster_locked: boolean
          rules_ar: string | null
          rules_code: string
          rules_en: string | null
          rules_version: number
          schedule_item_id: string | null
          season_year: number
          sport_id: string | null
          squad_max: number | null
          squad_min: number | null
          starts_on: string | null
          status: Database["public"]["Enums"]["tournament_status"]
          team_size: number | null
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tournaments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_upsert_match_event: {
        Args: {
          p_event: Json
          p_event_id: string
          p_expected_version: number
          p_match_id: string
        }
        Returns: {
          created_at: string
          event_type: string
          id: string
          match_id: string
          minute: number | null
          note: string | null
          team_id: string | null
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "match_events"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      begin_temporary_password_change: {
        Args: {
          p_requested_attempt_id: string
          p_requested_cycle_id: string
          p_user_id: string
        }
        Returns: Json
      }
      bootstrap_first_admin: { Args: { p_user_id: string }; Returns: boolean }
      cancel_team_invite: {
        Args: { p_invite_id: string }
        Returns: {
          created_at: string
          id: string
          invited_by: string
          message: string | null
          player_id: string
          requested_position: string | null
          requested_role: string
          responded_at: string | null
          response_reason: string | null
          status: string
          team_id: string
          tournament_id: string
        }
        SetofOptions: {
          from: "*"
          to: "team_invites"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      captain_remove_team_member: {
        Args: {
          p_expected_team_version: number
          p_participant_id: string
          p_team_id: string
        }
        Returns: undefined
      }
      captain_update_team_member: {
        Args: {
          p_expected_team_version: number
          p_participant_id: string
          p_position: string
          p_role: string
          p_team_id: string
        }
        Returns: {
          id: string
          is_free_agent: boolean
          position: string | null
          registered_at: string
          team_id: string | null
          team_role: string | null
          tournament_id: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tournament_participants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      check_in_match_attendee: {
        Args: { p_attendee_user_id: string; p_match_id: string }
        Returns: Json
      }
      compute_group_standings: {
        Args: { p_group_id: string; p_tournament_id: string }
        Returns: {
          losses: number
          played: number
          points: number
          sets_diff: number
          sets_lost: number
          sets_won: number
          team_id: string
          wins: number
        }[]
      }
      compute_league_standings: {
        Args: { p_tournament_id: string }
        Returns: {
          draws: number
          ga: number
          gd: number
          gf: number
          losses: number
          played: number
          points: number
          team_id: string
          wins: number
        }[]
      }
      confirm_temporary_password_ready: {
        Args: { p_cycle_id: string; p_user_id: string }
        Returns: boolean
      }
      create_team: {
        Args: { p_team: Json; p_tournament_id: string }
        Returns: {
          captain_user_id: string | null
          created_at: string
          crest_url: string | null
          club_code: string | null
          entry_kind: string
          id: string
          is_locked: boolean
          name: string
          owner_user_id: string
          pot: number | null
          seed: number | null
          tournament_id: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tournament_teams"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      decline_team_invite: {
        Args: { p_invite_id: string; p_reason: string }
        Returns: {
          created_at: string
          id: string
          invited_by: string
          message: string | null
          player_id: string
          requested_position: string | null
          requested_role: string
          responded_at: string | null
          response_reason: string | null
          status: string
          team_id: string
          tournament_id: string
        }
        SetofOptions: {
          from: "*"
          to: "team_invites"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fill_football_roster_vacancy: {
        Args: {
          p_athlete_id: string
          p_expected_team_version: number
          p_position: string
          p_role: string
          p_team_id: string
        }
        Returns: Json
      }
      finalize_login_otp_reservation: {
        Args: { p_consume: boolean; p_otp_id: string; p_reservation_id: string }
        Returns: boolean
      }
      finalize_password_change: {
        Args: {
          p_completion_id?: string
          p_completion_key?: string
          p_cycle_id?: string
          p_user_id: string
        }
        Returns: boolean
      }
      generate_football_playoffs: {
        Args: { p_tournament_id: string }
        Returns: number
      }
      generate_football_pot_draw: {
        Args: { p_tournament_id: string }
        Returns: number
      }
      generate_full_bracket: {
        Args: { p_tournament_id: string }
        Returns: undefined
      }
      generate_group_stage: {
        Args: { p_best_of?: number; p_tournament_id: string }
        Returns: number
      }
      get_admin_sport_registration_capabilities: {
        Args: never
        Returns: {
          name_ar: string
          name_en: string
          registration_policy: string
          sport_id: string
          sport_key: string
          supports_female: boolean
        }[]
      }
      get_admin_sport_tournament_capabilities: {
        Args: never
        Returns: {
          name_ar: string
          name_en: string
          registration_policy: string
          rules_code: string
          sport_id: string
          sport_key: string
          supports_female: boolean
        }[]
      }
      get_admin_tournament_workspace: {
        Args: { p_tournament_id: string }
        Returns: Json
      }
      get_free_agent_marketplace: {
        Args: { p_tournament_id: string }
        Returns: {
          availability: string[]
          avatar_url: string
          bio: string
          athlete_id: string
          endorsement_count: number
          full_name_ar: string
          full_name_en: string
          participant_id: string
          pending_invite_status: string
          position: string
          preferred_side: string
          secondary_position: string
          skill_level: number
          user_id: string
          years_playing: number
        }[]
      }
      get_match_attendance_workspace: {
        Args: { p_match_id: string }
        Returns: Json
      }
      get_my_profile: {
        Args: never
        Returns: {
          activated_at: string | null
          avatar_url: string | null
          created_at: string
          email: string
          athlete_number: string | null
          registration_group: string | null
          full_name_ar: string | null
          full_name_en: string | null
          gender: string | null
          id: string
          invited_at: string | null
          kunya: string | null
          must_change_password: boolean
          phone: string | null
          project_start_date: string | null
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "profiles"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_registration_state: {
        Args: { p_tournament_id: string }
        Returns: Json
      }
      get_release_maintenance_state: {
        Args: never
        Returns: {
          active: boolean
          code: string
        }[]
      }
      get_team_candidates: {
        Args: {
          p_after_user_id: string
          p_page_size: number
          p_search: string
          p_team_id: string
        }
        Returns: {
          avatar_url: string
          full_name_ar: string
          full_name_en: string
          in_other_team: boolean
          is_registered: boolean
          pending_invite: boolean
          position: string
          secondary_position: string
          user_id: string
        }[]
      }
      get_tournament_readiness: {
        Args: { p_tournament_id: string }
        Returns: {
          code: string
          details: Json
          entity_id: string
          entity_type: string
          severity: string
        }[]
      }
      get_tournament_roster: {
        Args: { p_tournament_id: string }
        Returns: {
          activation_status: string
          avatar_url: string
          athlete_id: string
          entry_id: string
          entry_kind: string
          full_name_ar: string
          full_name_en: string
          position: string
          rostered_at: string
          team_id: string
          team_role: string
          tournament_id: string
          user_id: string
        }[]
      }
      get_tournament_standings: {
        Args: { p_group_id?: string; p_tournament_id: string }
        Returns: {
          competition_points: number
          conceded: number
          difference: number
          drawn: number
          group_id: string
          lost: number
          metrics: Json
          played: number
          qualification_band: string
          rank: number
          scored: number
          standings_revision: string
          team_id: string
          tie_reason: string
          tie_status: string
          tournament_id: string
          won: number
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      leave_tournament_team: {
        Args: { p_tournament_id: string }
        Returns: undefined
      }
      mark_password_set: { Args: never; Returns: undefined }
      move_email_to_dlq: {
        Args: {
          dlq_name: string
          message_reference: string
          payload: Json
          queue_message_id: number
          reason_code: string
          source_queue: string
          template_name: string
        }
        Returns: number
      }
      peer_list_directory_page: {
        Args: {
          p_after_id?: string
          p_after_sort_key?: string
          p_limit?: number
          p_search?: string
        }
        Returns: {
          activated_user_id: string
          avatar_url: string
          cursor_sort_key: string
          directory_id: string
          full_name_ar: string
          full_name_en: string
          pending: boolean
        }[]
      }
      purge_email_operational_data: {
        Args: { retention_before: string }
        Returns: {
          auth_dlq_rows_deleted: number
          log_rows_deleted: number
          transactional_dlq_rows_deleted: number
        }[]
      }
      record_email_accepted_and_delete: {
        Args: {
          message_reference: string
          queue_message_id: number
          queue_name: string
          template_name: string
        }
        Returns: boolean
      }
      record_email_rate_limit: {
        Args: {
          message_reference: string
          retry_until: string
          template_name: string
        }
        Returns: boolean
      }
      register_football_team: {
        Args: {
          p_creator_position: string
          p_creator_role: string
          p_selections: Json
          p_team_name: string
          p_tournament_id: string
        }
        Returns: Json
      }
      register_for_tournament: {
        Args: { p_registration_mode: string; p_tournament_id: string }
        Returns: {
          id: string
          is_free_agent: boolean
          position: string | null
          registered_at: string
          team_id: string | null
          team_role: string | null
          tournament_id: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "tournament_participants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_football_roster_member: {
        Args: {
          p_expected_team_version: number
          p_member_id: string
          p_member_kind: string
          p_team_id: string
        }
        Returns: Json
      }
      request_signup_lookup_profile: {
        Args: { p_email: string }
        Returns: {
          activated_at: string
          email: string
          id: string
        }[]
      }
      request_signup_lookup_roster: {
        Args: { p_email: string }
        Returns: {
          email: string
          full_name_ar: string
          full_name_en: string
          gender: string
        }[]
      }
      reserve_login_otp: {
        Args: { p_code_hash: string; p_email: string; p_reservation_id: string }
        Returns: {
          otp_id: string
          outcome: string
        }[]
      }
      reserve_password_completion: {
        Args: {
          p_completion_id: string
          p_completion_key: string
          p_cycle_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      search_football_roster_candidates: {
        Args: {
          p_after_athlete_id: string
          p_page_size: number
          p_search: string
          p_tournament_id: string
        }
        Returns: {
          activated: boolean
          availability_status: string
          avatar_url: string
          athlete_id: string
          full_name_ar: string
          full_name_en: string
          position: string
          secondary_position: string
          user_id: string
        }[]
      }
      send_team_invite: {
        Args: {
          p_expected_team_version: number
          p_invitee_user_id: string
          p_message: string
          p_requested_position: string
          p_requested_role: string
          p_team_id: string
        }
        Returns: {
          created_at: string
          id: string
          invited_by: string
          message: string | null
          player_id: string
          requested_position: string | null
          requested_role: string
          responded_at: string | null
          response_reason: string | null
          status: string
          team_id: string
          tournament_id: string
        }
        SetofOptions: {
          from: "*"
          to: "team_invites"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_roster_lock: {
        Args: { p_locked: boolean; p_tournament_id: string }
        Returns: undefined
      }
      transfer_team_captain: {
        Args: {
          p_expected_team_version: number
          p_new_captain_user_id: string
          p_team_id: string
        }
        Returns: {
          captain_user_id: string | null
          created_at: string
          crest_url: string | null
          club_code: string | null
          entry_kind: string
          id: string
          is_locked: boolean
          name: string
          owner_user_id: string
          pot: number | null
          seed: number | null
          tournament_id: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tournament_teams"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      unregister_from_tournament: {
        Args: { p_tournament_id: string }
        Returns: undefined
      }
      update_team_presentation: {
        Args: {
          p_crest_url: string
          p_club_code: string
          p_expected_version: number
          p_name: string
          p_team_id: string
        }
        Returns: {
          captain_user_id: string | null
          created_at: string
          crest_url: string | null
          club_code: string | null
          entry_kind: string
          id: string
          is_locked: boolean
          name: string
          owner_user_id: string
          pot: number | null
          seed: number | null
          tournament_id: string
          version: number
        }
        SetofOptions: {
          from: "*"
          to: "tournament_teams"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      activity_status: "going" | "interested" | "planning" | "resting"
      agenda_class: "mandatory" | "reserved" | "optional" | "break"
      app_role: "admin" | "guest"
      rating_target_type:
        | "schedule_item"
        | "restaurant"
        | "tournament"
        | "arrival"
        | "departure"
        | "transfer_to_venue"
        | "return_transfer"
        | "overall"
      schedule_tab: "venue" | "tournaments" | "sessions"
      tournament_format: "solo" | "team" | "1v1" | "fitness"
      tournament_status: "upcoming" | "in_progress" | "completed"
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
      activity_status: ["going", "interested", "planning", "resting"],
      agenda_class: ["mandatory", "reserved", "optional", "break"],
      app_role: ["admin", "guest"],
      rating_target_type: [
        "schedule_item",
        "restaurant",
        "tournament",
        "arrival",
        "departure",
        "transfer_to_venue",
        "return_transfer",
        "overall",
      ],
      schedule_tab: ["venue", "tournaments", "sessions"],
      tournament_format: ["solo", "team", "1v1", "fitness"],
      tournament_status: ["upcoming", "in_progress", "completed"],
    },
  },
} as const
