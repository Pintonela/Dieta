export type ExamResult = { label: string; value: string; unit: string; details: string };
export type ExamGroup = { category: string; results: ExamResult[] };
export type Exam = { id: string; name: string; /** Dia em que o arquivo foi guardado: a data da coleta não vem separada. */ savedOn: Date | null; total: number; groups: ExamGroup[] };

const isDict = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '');

/** Os exames que a pessoa guardou pelo site, do mais novo para o mais antigo. Mostra o que foi lido do arquivo, sem julgar o resultado. */
export function parseExams(body: string): Exam[] {
  const answer: unknown = JSON.parse(body);
  if (!isDict(answer) || !('state' in answer)) throw new Error('Resposta inesperada.');
  const list = isDict(answer.state) && Array.isArray(answer.state.exams) ? answer.state.exams.filter(isDict) : [];
  return list.map((exam, index) => {
    const groups = new Map<string, ExamResult[]>();
    const results = Array.isArray(exam.results) ? exam.results.filter(isDict) : [];
    for (const result of results) {
      const label = text(result.label);
      if (!label) continue;
      const category = text(result.category) || 'Outros exames';
      groups.set(category, [...(groups.get(category) ?? []), { label, value: text(result.value), unit: text(result.unit), details: text(result.details) }]);
    }
    const saved = new Date(text(exam.uploadedAt));
    return {
      id: text(exam.id) || String(index), name: text(exam.fileName).replace(/\.pdf$/i, '') || 'Exame', savedOn: Number.isNaN(saved.getTime()) ? null : saved,
      total: [...groups.values()].flat().length, groups: [...groups].map(([category, items]) => ({ category, results: items })),
    };
  }).sort((a, b) => (b.savedOn?.getTime() ?? 0) - (a.savedOn?.getTime() ?? 0));
}
