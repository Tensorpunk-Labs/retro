export type Severity = 'error' | 'warning' | 'info';

export interface ValidationResult {
  code: string;
  severity: Severity;
  message: string;
  level?: string;
  target?: string;
  line?: number;
}

export interface SemanticCheckPair {
  upperLevel: string;
  lowerLevel: string;
  upperContent: string;
  lowerContent: string;
  prompt: string;
}
