export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { audioBase64, model = 'whisper-large-v3', language, prompt } = req.body || {};
    if (!audioBase64) return res.status(400).json({ error: 'Missing audioBase64' });

    const apiKey = req.headers['x-groq-key'] || process.env.GROQ_API_KEY;
    if (!apiKey) return res.status(500).json({ error: 'GROQ_API_KEY not configured on server.' });

    const audioBuffer = Buffer.from(audioBase64, 'base64');
    const form = new FormData();
    form.append('file', new Blob([audioBuffer], { type: 'audio/wav' }), 'chunk.wav');
    form.append('model', model === 'whisper-large-v3-turbo' ? 'whisper-large-v3-turbo' : 'whisper-large-v3');
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    form.append('timestamp_granularities[]', 'word');
    form.append('timestamp_granularities[]', 'segment');

    if (language && language !== 'auto' && language !== 'hinglish') {
      form.append('language', language);
    }
    if (prompt && String(prompt).trim()) {
      form.append('prompt', String(prompt).trim().slice(0, 600));
    }

    const upstream = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    const data = await upstream.json();
    return res.status(upstream.status).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Transcription proxy failed' });
  }
}