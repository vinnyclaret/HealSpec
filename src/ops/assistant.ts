import type { Rule } from "../core/types.ts";
import { readReleaseReport } from "./reports.ts";

const messages = {
  en: {
    decision: "Release decision", confidence: "Confidence", latency: "Measured p95",
    unavailable: "Unavailable", rules: "Failed rules", noRules: "No failed rules recorded.",
    evidence: "Document evidence", noEvidence: "No matching document citations recorded.",
    report: "Source report", help: "Ask about the decision, failed rules, latency, or evidence.",
    supported: /\b(release|why|blocked|decision|rules?|latency|p95|tests?|evidence|sources?|summary|status|fail\w*)\b/i,
  },
  es: {
    decision: "Decisión de lanzamiento", confidence: "Confianza", latency: "p95 medido",
    unavailable: "No disponible", rules: "Reglas incumplidas", noRules: "No hay reglas incumplidas registradas.",
    evidence: "Evidencia documental", noEvidence: "No hay citas documentales registradas.",
    report: "Informe de origen", help: "Pregunta por la decisión, las reglas, la latencia o la evidencia.",
    supported: /decisi[oó]n|lanzamiento|por qu[eé]|regla|latencia|p95|evidencia|fuente|resumen|fall|bloque/i,
  },
  ta: {
    decision: "வெளியீட்டு முடிவு", confidence: "நம்பிக்கை மதிப்பெண்", latency: "அளவிடப்பட்ட p95",
    unavailable: "கிடைக்கவில்லை", rules: "தோல்வியடைந்த விதிகள்", noRules: "விதித் தோல்விகள் பதிவாகவில்லை.",
    evidence: "ஆவணச் சான்றுகள்", noEvidence: "பொருத்தமான ஆவண மேற்கோள்கள் பதிவாகவில்லை.",
    report: "மூல அறிக்கை", help: "முடிவு, விதிகள், தாமதம் அல்லது சான்றுகள் பற்றிக் கேளுங்கள்.",
    supported: /முடிவு|வெளியீடு|ஏன்|விதி|தாமதம்|p95|சான்று|ஆதாரம்|சுருக்கம்|தோல்வி|தடை/,
  },
};

export type Language = keyof typeof messages;

const descriptions: Partial<Record<Rule, Record<Language, string>>> = {
  CONTRACT_DRIFT: {
    en: "The quote response broke the expected contract.",
    es: "La respuesta de cotización incumplió el contrato esperado.",
    ta: "காப்பீட்டுக் கட்டணப் பதில் எதிர்பார்த்த ஒப்பந்தத்துடன் பொருந்தவில்லை.",
  },
  LATENCY_BUDGET_BREACH: {
    en: "The quote endpoint exceeded the latency budget or lacked usable timings.",
    es: "El servicio de cotización superó el límite de latencia o faltaron mediciones válidas.",
    ta: "கட்டணச் சேவை தாமத வரம்பை மீறியது அல்லது செல்லுபடியான நேர அளவீடு கிடைக்கவில்லை.",
  },
  EXTERNAL_TEST_FAILURE: {
    en: "The imported test report failed, was unavailable, or had no passing cases.",
    es: "El informe de pruebas importado falló, no estaba disponible o no tenía casos aprobados.",
    ta: "இறக்குமதி செய்த சோதனை அறிக்கையில் தோல்வி உள்ளது, அறிக்கை கிடைக்கவில்லை அல்லது தேர்ச்சி பெற்ற சோதனை இல்லை.",
  },
};

export async function openAssistant(root: string, id: string, language: Language) {
  const report = await readReleaseReport(root, id);
  const message = messages[language];
  return (question: string): string => {
    if (question.length > 500 || !message.supported.test(question)) return message.help;
    return [
      `${message.decision}: ${report.decision}`,
      `${message.confidence}: ${report.confidence}/100`,
      `${message.latency}: ${report.p95 === null ? message.unavailable : `${report.p95.toFixed(1)} ms`}`,
      message.rules,
      ...(report.failures.length ? report.failures.map(rule => {
        const description = descriptions[rule]?.[language];
        return description ? `- ${rule} · ${description}` : `- ${rule}`;
      }) : [message.noRules]),
      message.evidence,
      ...(report.evidence.length ? report.evidence.map(item => `- ${item.rule} · ${item.source}`) : [message.noEvidence]),
      `${message.report}: ${report.file}`,
    ].join("\n");
  };
}
