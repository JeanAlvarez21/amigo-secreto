// Vercel Serverless Function - Proxy seguro para Groq API (compatible con OpenAI)
// Las API keys están en variables de entorno, NO en el código

module.exports = async function handler(req, res) {
    // CORS headers (para todas las respuestas)
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    // Handle preflight request
    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    // Solo permitir POST
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }
    try {
        const { name, traits } = req.body;

        if (!name || !traits) {
            return res.status(400).json({ error: 'Faltan parámetros: name y traits' });
        }

        // API Keys desde variables de entorno (seguras!)
        // Se prueban en orden: si una falla o se agota (límite gratis), se usa la siguiente
        const apiKeys = [
            process.env.GROQ_API_KEY,
            process.env.GROQ_API_KEY_1,
            process.env.GROQ_API_KEY_2,
            process.env.GROQ_API_KEY_3
        ].filter(Boolean); // Filtrar keys undefined

        if (apiKeys.length === 0) {
            console.error('❌ CRITICAL: No API keys found in environment');
            console.error('Available env vars:', Object.keys(process.env).filter(k => k.includes('GROQ')));
            return res.status(500).json({ error: 'No hay API keys configuradas' });
        }

        // Modelo configurable sin tocar código (ver https://console.groq.com/docs/models)
        const model = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

        // Año de la Navidad en curso: de enero a junio cuenta como la Navidad anterior.
        // Misma regla que getChristmasYear() en public/cert-common.js.
        const now = new Date();
        const christmasYear = now.getMonth() < 6 ? now.getFullYear() - 1 : now.getFullYear();

        // Recortar entradas: el prompt no necesita más y evita textos enormes
        const friend = String(name).trim().slice(0, 40);
        const traitsText = String(traits).trim().slice(0, 60);

        const angles = [
            "despiadado", "cínico", "apocalíptico", "trágico", "absurdo",
            "de humor negro puro", "pasivo-agresivo", "legendario", "memeable"
        ];
        const angle = angles[Math.floor(Math.random() * angles.length)];

        const prompt = `Eres un comediante de roast especialista en humor negro y sátira. Escribe UNA sola frase (máximo 25 palabras) para un certificado de "reconocimiento" de broma que se entrega en una fiesta de amigo secreto entre amigos.

Contexto: si mencionas fechas, estamos en la Navidad ${christmasYear}.
Persona: ${friend}.
Características: ${traitsText}.

GLOSARIO (solo para entender expresiones; NO uses las que no estén en las características):
- "Migajero/a": se arrastra por amor y acepta las "migajas" de atención.
- "Mala copa" / "Belicoso/a": se pone agresivo o insoportable cuando bebe.
- "Intenso/a": exagera todo, sobre todo en las relaciones.

INSTRUCCIONES:
- La frase DEBE empezar con "Por..." y premiar las características como si fueran un logro oficial.
- Humor negro de verdad: sarcasmo cruel, ironía, exageración absurda y consecuencias trágicas o humillantes (soledad, resacas eternas, deudas, ruina social, terapia, funerales, la familia que ya se rindió).
- Que duela un poco y haga reír: ácida, específica y nada genérica.
- Habla de la persona en tercera persona (nunca "tú").
- PROHIBIDO: cursilerías, moralejas, consejos, emojis, hashtags o frases tibias.
- Sin burlas por raza, religión, orientación sexual, discapacidad, enfermedades reales o aspecto físico: la burla va SOLO por las características dadas.
- Tono de esta vez: ${angle}.

Responde solo con la frase, sin comillas ni explicaciones.`;

        const body = {
            model,
            messages: [{ role: 'user', content: prompt }],
            temperature: 1,
            // Holgado: los modelos que razonan gastan tokens antes de la respuesta
            max_tokens: 1024
        };
        // gpt-oss razona antes de responder: con "low" es más rápido y gasta menos cuota
        if (model.startsWith('openai/gpt-oss')) {
            body.reasoning_effort = 'low';
        }

        let content = null;
        let lastStatus = 500;

        for (let i = 0; i < apiKeys.length; i++) {
            let response;
            try {
                response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${apiKeys[i]}`
                    },
                    body: JSON.stringify(body)
                });
            } catch (networkError) {
                lastStatus = 502;
                continue; // Error de red: probar la siguiente key
            }

            if (response.ok) {
                const data = await response.json();
                content = data.choices?.[0]?.message?.content;
                if (content) break;
                lastStatus = 500;
                continue; // Respuesta vacía: probar la siguiente key
            }

            lastStatus = response.status;
            // 429 = límite agotado, 401/403 = key inválida o revocada, 5xx = Groq caído
            const tryNext = [401, 403, 429].includes(response.status) || response.status >= 500;
            // NO loguear la key ni el cuerpo del error, solo qué número de key falló
            console.warn(`Groq key #${i + 1} falló con HTTP ${response.status}${tryNext && i < apiKeys.length - 1 ? ', probando la siguiente' : ''}`);
            if (!tryNext) break; // Error de la petición (400, 404...): otra key no lo arregla
        }

        if (!content) {
            return res.status(lastStatus).json({ error: 'No se pudo generar la respuesta. Intenta de nuevo.' });
        }

        // Quitar bloques de razonamiento <think>...</think> (modelos tipo Qwen)
        let text = content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

        // Limpiar markdown
        text = text.replace(/\*\*/g, '').replace(/\*/g, '');

        // Extraer solo la frase que empieza con "Por..."
        const porMatch = text.match(/Por[^.!?]*[.!?]/i);
        if (porMatch) {
            text = porMatch[0];
        }

        return res.status(200).json({ description: text });

    } catch (error) {
        // NO loguear error - puede contener información sensible
        return res.status(500).json({ error: 'Error interno del servidor' });
    }
}
