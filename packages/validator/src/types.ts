export type Severity = 'error' | 'warning' | 'info';

export interface ValidationResult {
  code: string;
  severity: Severity;
  message: string;
  level?: string;
  target?: string;
  line?: number;
  /**
   * For linked-program validation: which loaded module produced this
   * result. Absent for single-file validation. Set to '<root>' for the
   * entry-point file when validating a LinkedProgram.
   */
  file?: string;
}

export interface SemanticCheckPair {
  upperLevel: string;
  lowerLevel: string;
  upperContent: string;
  lowerContent: string;
  prompt: string;
}
