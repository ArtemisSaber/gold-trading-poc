
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "gold_quotes": {
                  Row: {
                    "currency": string,"id": number,"price_per_oz": number,"quoted_at": string,"source": string,"source_updated_at": string | null,"symbol": string
                  }
                  ComputedFields: never
                  Insert: {
                    "currency"?: string,"id"?: never,"price_per_oz": number,"quoted_at"?: string,"source": string,"source_updated_at"?: string | null,"symbol"?: string
                  }
                  Update: {
                    "currency"?: string,"id"?: never,"price_per_oz"?: number,"quoted_at"?: string,"source"?: string,"source_updated_at"?: string | null,"symbol"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"email": string,"id": string,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"id": string,"role"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"id"?: string,"role"?: string
                  }
                  Relationships: [
                    
                  ]
                },"trade_in_amendments": {
                  Row: {
                    "created_at": string,"id": string,"karat_after": number | null,"karat_before": number | null,"note": string | null,"previous_admin_note": string | null,"previous_price": number | null,"previous_status": string,"trade_in_id": string,"weight_after": number | null,"weight_before": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"karat_after"?: number | null,"karat_before"?: number | null,"note"?: string | null,"previous_admin_note"?: string | null,"previous_price"?: number | null,"previous_status": string,"trade_in_id": string,"weight_after"?: number | null,"weight_before"?: number | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"karat_after"?: number | null,"karat_before"?: number | null,"note"?: string | null,"previous_admin_note"?: string | null,"previous_price"?: number | null,"previous_status"?: string,"trade_in_id"?: string,"weight_after"?: number | null,"weight_before"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "trade_in_amendments_trade_in_id_fkey"
      columns: ["trade_in_id"]
isOneToOne: false
      referencedRelation: "trade_ins"
      referencedColumns: ["id"]
    }
                  ]
                },"trade_in_photos": {
                  Row: {
                    "amendment_id": string | null,"created_at": string,"id": string,"path": string,"trade_in_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amendment_id"?: string | null,"created_at"?: string,"id"?: string,"path": string,"trade_in_id": string
                  }
                  Update: {
                    "amendment_id"?: string | null,"created_at"?: string,"id"?: string,"path"?: string,"trade_in_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trade_in_photos_amendment_id_fkey"
      columns: ["amendment_id"]
isOneToOne: false
      referencedRelation: "trade_in_amendments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trade_in_photos_trade_in_id_fkey"
      columns: ["trade_in_id"]
isOneToOne: false
      referencedRelation: "trade_ins"
      referencedColumns: ["id"]
    }
                  ]
                },"trade_ins": {
                  Row: {
                    "admin_note": string | null,"advisory_price": number | null,"ai_error": string | null,"ai_evaluated_at": string | null,"ai_model": string | null,"ai_result": Json | null,"created_at": string,"customer_responded_at": string | null,"declared_karat": number | null,"declared_weight_g": number | null,"description": string | null,"est_gold_weight_g": number | null,"est_purity": number | null,"final_price": number | null,"id": string,"payout_rate": number | null,"reviewed_at": string | null,"reviewed_by": string | null,"spot_price_per_oz": number | null,"spot_quoted_at": string | null,"status": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_note"?: string | null,"advisory_price"?: number | null,"ai_error"?: string | null,"ai_evaluated_at"?: string | null,"ai_model"?: string | null,"ai_result"?: Json | null,"created_at"?: string,"customer_responded_at"?: string | null,"declared_karat"?: number | null,"declared_weight_g"?: number | null,"description"?: string | null,"est_gold_weight_g"?: number | null,"est_purity"?: number | null,"final_price"?: number | null,"id"?: string,"payout_rate"?: number | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"spot_price_per_oz"?: number | null,"spot_quoted_at"?: string | null,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "admin_note"?: string | null,"advisory_price"?: number | null,"ai_error"?: string | null,"ai_evaluated_at"?: string | null,"ai_model"?: string | null,"ai_result"?: Json | null,"created_at"?: string,"customer_responded_at"?: string | null,"declared_karat"?: number | null,"declared_weight_g"?: number | null,"description"?: string | null,"est_gold_weight_g"?: number | null,"est_purity"?: number | null,"final_price"?: number | null,"id"?: string,"payout_rate"?: number | null,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"spot_price_per_oz"?: number | null,"spot_quoted_at"?: string | null,"status"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trade_ins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "amend_trade_in":
{ Args: { "p_declared_karat"?: number,"p_declared_weight_g"?: number,"p_id": string,"p_note"?: string,"p_photo_paths"?: (string)[] }; Returns: {
              "admin_note": string | null,
"advisory_price": number | null,
"ai_error": string | null,
"ai_evaluated_at": string | null,
"ai_model": string | null,
"ai_result": Json | null,
"created_at": string,
"customer_responded_at": string | null,
"declared_karat": number | null,
"declared_weight_g": number | null,
"description": string | null,
"est_gold_weight_g": number | null,
"est_purity": number | null,
"final_price": number | null,
"id": string,
"payout_rate": number | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"spot_price_per_oz": number | null,
"spot_quoted_at": string | null,
"status": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "trade_ins"
        isOneToOne: true
        isSetofReturn: false
      } },
"check_trade_in_photos":
{ Args: { "p_paths": (string)[] }; Returns: undefined
                           },
"create_trade_in":
{ Args: { "p_declared_karat"?: number,"p_declared_weight_g"?: number,"p_description"?: string,"p_photo_paths": (string)[] }; Returns: string
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"respond_to_offer":
{ Args: { "p_decision": string,"p_expected_price": number,"p_id": string }; Returns: {
              "admin_note": string | null,
"advisory_price": number | null,
"ai_error": string | null,
"ai_evaluated_at": string | null,
"ai_model": string | null,
"ai_result": Json | null,
"created_at": string,
"customer_responded_at": string | null,
"declared_karat": number | null,
"declared_weight_g": number | null,
"description": string | null,
"est_gold_weight_g": number | null,
"est_purity": number | null,
"final_price": number | null,
"id": string,
"payout_rate": number | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"spot_price_per_oz": number | null,
"spot_quoted_at": string | null,
"status": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "trade_ins"
        isOneToOne: true
        isSetofReturn: false
      } },
"review_trade_in":
{ Args: { "p_decision": string,"p_final_price"?: number,"p_id": string,"p_note"?: string }; Returns: {
              "admin_note": string | null,
"advisory_price": number | null,
"ai_error": string | null,
"ai_evaluated_at": string | null,
"ai_model": string | null,
"ai_result": Json | null,
"created_at": string,
"customer_responded_at": string | null,
"declared_karat": number | null,
"declared_weight_g": number | null,
"description": string | null,
"est_gold_weight_g": number | null,
"est_purity": number | null,
"final_price": number | null,
"id": string,
"payout_rate": number | null,
"reviewed_at": string | null,
"reviewed_by": string | null,
"spot_price_per_oz": number | null,
"spot_quoted_at": string | null,
"status": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "trade_ins"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
