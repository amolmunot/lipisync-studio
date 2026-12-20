export const config = {
  api: {
    bodyParser: { sizeLimit: '5mb' },
  },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const apiKey = req.headers['x-groq-key'] || process.env.GROQ_API_KEY;
  if (!apiKey) return res.status(401).json({ error: 'Missing GROQ_API_KEY' });

  try {
    const { audioBase64, model = 'whisper-large-v3', language = '', prompt = '' } = req.body || {};
    if (!audioBase64) return res.status(400).json({ error: 'Missing audioBase64' });

    const audioBuf = Buffer.from(audioBase64, 'base64');
    const fd = new FormData();
    fd.append('file', new Blob([audioBuf], { type: 'audio/wav' }), 'chunk.wav');
    fd.append('model', model);
    fd.append('response_format', 'verbose_json');
    fd.append('temperature', '0');
    fd.append('timestamp_granularities[]', 'word');
    fd.append('timestamp_granularities[]', 'segment');
    if (language) fd.append('language', language);
    if (prompt) fd.append('prompt', prompt);

    const upstream = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: fd,
    });
    const data = await upstream.json();
    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Transcription proxy failed' });
  }
}
