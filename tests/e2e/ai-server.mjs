import { createServer } from 'node:http';
const question = { question: '2 + 2 = ?', section: 'Addition', type: 'Multiple Choice', difficulty: 'Easy', options: ['4', '3', '2', '1'], correct: '4', explanation: '2 + 2 = 4.' };
const skills = ['conceptMastery', 'applicationSkill', 'problemDecomposition', 'logicalReasoning', 'errorAwareness', 'instructionFollowing'];
createServer(async (request, response) => {
  if (request.method !== 'POST') { response.end('ready'); return; }
  const chunks = []; for await (const chunk of request) chunks.push(chunk);
  try {
  const body = JSON.parse(Buffer.concat(chunks).toString());
  const prompt = body.messages.at(-1).content;
  const system = body.messages[0].content;
  const health = system.includes('service health check');
  if (body.model !== 'openai/gpt-6-luna' || body.reasoning?.effort !== 'medium' || body.models || !body.response_format?.json_schema?.schema) throw new Error('Unexpected AI contract');
  const data = health ? { ready: true } : JSON.parse(prompt.slice(prompt.indexOf('{'), prompt.lastIndexOf('}') + 1));
  const vi = data.language === 'vi' || system.includes('Requested language: vi');
  const explanation = vi ? 'Cộng hai và hai được bốn.' : 'Adding two and two gives four.';
  const answered = data.quizResults?.some(item => item.userAnswer && item.userAnswer !== '-');
  const metrics = Object.fromEntries(skills.map(key => [key, answered && key !== 'errorAwareness' ? (key === 'applicationSkill' ? 64 : key === 'conceptMastery' ? 39 : 70) : 0]));
  const skillEvidence = Object.fromEntries(skills.map(key => [key, answered && key !== 'errorAwareness'
    ? { evidenceQuestionIndices: [data.quizResults.findIndex(item => item.userAnswer && item.userAnswer !== '-' && !item.timedOut)] } : { evidenceQuestionIndices: [] }]));
  let output;
  if (health) output = { ready: true };
  else if ('userMessage' in data) output = { aiResponse: explanation };
  else if ('userAnswer' in data) output = { isCorrect: data.isCorrect, feedback: explanation, confidence: 1 };
  else if ('numCards' in data) output = { cards: Array.from({ length: data.numCards || 1 }, (_, i) => ({ form: i % 2 ? 'reverse-recall' : 'application', front: '2 + 2?', back: explanation })) };
  else if ('concept' in data) output = { questions: Array.from({ length: data.numQuestions || 1 }, () => ({ ...question })) };
  else if ('type' in data) {
    const levels = [...system.matchAll(/^- ([A-Za-z ]+) \((\d+)\):/gm)].flatMap(([, level, count]) => Array(Number(count)).fill(level));
    output = { questions: Array.from({ length: data.numQuestions || 1 }, (_, i) => ({
      ...question, explanation, difficulty: levels[i] ?? data.difficulty,
      ...(data.type === 'Short Answer' ? { type: 'Short Answer', options: undefined } : {}),
    })) };
  }
  else if ('quizResults' in data) output = { topicEn: 'Addition', topicVi: 'Phép cộng', en: { strengths: [], weaknesses: [], recommendations: ['Practice daily'] }, vi: { strengths: [], weaknesses: [], recommendations: ['Luyện tập hằng ngày'] }, cognitiveMetrics: metrics, skillEvidence, mistakes: (data.quizResults ?? []).flatMap((q, questionIndex) => !q.isCorrect && q.userAnswer && !q.timedOut && q.userAnswer !== '-' ? [{ questionIndex, category: 'Unclassified' }] : []) };
  else if ('topic' in data) output = { isValid: true, reason: '' };
  else output = { topicEn: 'Addition', topicVi: 'Phép cộng', en: { strengths: [], weaknesses: [], recommendations: ['Practice daily'] }, vi: { strengths: [], weaknesses: [], recommendations: ['Luyện tập hằng ngày'] }, cognitiveMetrics: metrics, skillEvidence, mistakes: (data.quizResults ?? []).flatMap((q, questionIndex) => !q.isCorrect && q.userAnswer && !q.timedOut && q.userAnswer !== '-' ? [{ questionIndex, category: 'Unclassified' }] : []) };
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(output) } }] }));
  } catch { response.statusCode = 400; response.end(JSON.stringify({ error: { message: 'Invalid fixture request' } })); }
}).listen(9098, '127.0.0.1');
