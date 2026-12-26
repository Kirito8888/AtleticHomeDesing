/** v3.15 · Tablas que solo guardan salud: se vacían al retirar el consentimiento (`health-consent.ts`; lo vigila su test). */
export const HEALTH_TABLES = [
  "recoveryMetrics", "healthSyncConflict", "healthDaily", "glucoseSample", "injury", "sessionPain", "morningCheck", "morningSymptom", "bodyZone",
  "cycleLog", "cycleProfile", "healthLog", "womenHealth", "wellbeingLog", "bodyComposition", "bodyMeasure", "progressPhoto", "biomarkerEntry", "biomarkerDef",
  "allergyProfile", "supplementLog", "supplement", "appointment", "sweatTest", "weightGoal", "healthReport",
] as const;
