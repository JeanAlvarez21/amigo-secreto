// Página independiente de certificados (/certificado).
// No enlaza a la página del sorteo ni lee sus datos guardados, para que nadie
// pueda ver los links ni las parejas desde aquí.
document.addEventListener('DOMContentLoaded', () => {
    const MAX_PHRASE = 200;

    const friendInput = document.getElementById('friend-input');
    const traitsInput = document.getElementById('traits-input');
    const modeButtons = [...document.querySelectorAll('.mode-btn')];
    const aiHint = document.getElementById('ai-hint');
    const manualBox = document.getElementById('manual-box');
    const manualPhrase = document.getElementById('manual-phrase');
    const manualCount = document.getElementById('manual-count');
    const generateBtn = document.getElementById('generate-btn');
    const loading = document.getElementById('loading');

    const certModal = document.getElementById('certificate-modal');
    const certAttributes = document.getElementById('cert-attributes');
    const certName = document.getElementById('cert-name');
    const certDescription = document.getElementById('cert-description');
    const regenBtn = document.getElementById('regen-btn');

    let mode = 'ai';
    let current = { name: '', traits: '', phrase: '' };

    // Año y nombre del evento
    document.getElementById('event-label').textContent = CertCommon.getEventLabel();
    document.getElementById('cert-event').textContent = CertCommon.getEventLabel();

    // Nombre que llega desde el regalo revelado (?para=, codificado)
    const params = new URLSearchParams(window.location.search);
    if (params.get('para')) {
        friendInput.value = CertCommon.decodeParam(params.get('para'));
    }

    // --- Modo: IA o a mano ---
    function setMode(newMode) {
        mode = newMode;
        modeButtons.forEach(btn => {
            const active = btn.dataset.mode === mode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-checked', String(active));
        });
        manualBox.classList.toggle('hidden', mode !== 'manual');
        aiHint.classList.toggle('hidden', mode !== 'ai');
    }
    modeButtons.forEach(btn => btn.addEventListener('click', () => setMode(btn.dataset.mode)));

    function updateCount() {
        manualCount.textContent = `${manualPhrase.value.length}/${MAX_PHRASE}`;
    }
    manualPhrase.addEventListener('input', updateCount);

    // --- Validación ---
    function validate() {
        const name = friendInput.value.trim();
        const traits = traitsInput.value.trim().replace(/\s+/g, ' ');

        if (!name) {
            alert('Escribe el nombre de tu amigo secreto.');
            friendInput.focus();
            return null;
        }
        if (!traits) {
            alert('Descríbelo en 2 palabras (ej: Mala copa, Migajero).');
            traitsInput.focus();
            return null;
        }
        if (traits.split(' ').length > 4) { // "Mala copa, migajero" son 3 palabras
            alert('Que sean solo 2 palabras o características (ej: Mala copa, Migajero).');
            traitsInput.focus();
            return null;
        }

        let phrase = '';
        if (mode === 'manual') {
            // Quitar comillas que el usuario haya puesto: el certificado ya las agrega
            phrase = manualPhrase.value.trim().replace(/^["“”«]+|["“”»]+$/g, '').trim();
            if (phrase.length < 5) {
                alert('Escribe tu frase para el certificado.');
                manualPhrase.focus();
                return null;
            }
        }
        return { name, traits, phrase };
    }

    // --- Certificado ---
    function renderCertificate() {
        certAttributes.textContent = current.traits.toUpperCase();
        certName.textContent = current.name;
        certDescription.textContent = `"${current.phrase}"`;
    }

    function openCertificate() {
        renderCertificate();
        certModal.classList.remove('hidden');
        document.body.classList.add('modal-open');
        triggerConfetti();
    }

    function closeCertificate() {
        certModal.classList.add('hidden');
        document.body.classList.remove('modal-open');
    }

    async function generate() {
        const data = validate();
        if (!data) return;

        generateBtn.disabled = true;
        loading.classList.remove('hidden');
        try {
            const phrase = mode === 'manual'
                ? data.phrase
                : await CertCommon.getPhrase(data.name, data.traits);
            current = { ...data, phrase };
            openCertificate();
        } finally {
            generateBtn.disabled = false;
            loading.classList.add('hidden');
        }
    }

    generateBtn.addEventListener('click', generate);
    [friendInput, traitsInput].forEach(input => input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') generate();
    }));

    // Otra frase con IA (también sirve si la frase actual era escrita a mano)
    regenBtn.addEventListener('click', async () => {
        if (!current.name) return;
        const original = regenBtn.innerHTML;
        regenBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generando...';
        regenBtn.disabled = true;
        try {
            current.phrase = await CertCommon.getPhrase(current.name, current.traits);
            renderCertificate();
        } finally {
            regenBtn.innerHTML = original;
            regenBtn.disabled = false;
        }
    });

    // Editar la frase a mano partiendo de la actual (sea de la IA o propia)
    document.getElementById('edit-phrase-btn').addEventListener('click', () => {
        closeCertificate();
        setMode('manual');
        manualPhrase.value = current.phrase.slice(0, MAX_PHRASE);
        updateCount();
        manualPhrase.focus();
        manualPhrase.setSelectionRange(manualPhrase.value.length, manualPhrase.value.length);
    });

    document.getElementById('download-pdf-btn').addEventListener('click', (e) => {
        CertCommon.downloadPdf(document.getElementById('printable-cert'), current.name, e.currentTarget);
    });
    document.getElementById('print-btn').addEventListener('click', () => window.print());
    document.getElementById('close-cert').addEventListener('click', closeCertificate);

    // --- Efectos ---
    function triggerConfetti() {
        const colors = ['#d42426', '#165b33', '#f8b229', '#ffffff'];
        for (let i = 0; i < 50; i++) {
            setTimeout(() => {
                const conf = document.createElement('div');
                conf.classList.add('confetti');
                conf.style.left = Math.random() * 100 + 'vw';
                conf.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
                conf.style.animationDuration = (Math.random() * 4 + 6) + 's';
                conf.style.opacity = '0.8';
                document.body.appendChild(conf);
                setTimeout(() => conf.remove(), 30000);
            }, i * 80);
        }
    }

    function createSnow() {
        const snowContainer = document.getElementById('snow-container');
        const shapes = ['❄', '❅', '❆', '•', '●', '★'];
        setInterval(() => {
            if (document.hidden) return;
            const flake = document.createElement('div');
            flake.classList.add('snowflake');
            flake.textContent = shapes[Math.floor(Math.random() * shapes.length)];
            flake.style.left = Math.random() * 100 + 'vw';
            const duration = Math.random() * 3 + 3;
            flake.style.fontSize = (Math.random() * 10 + 10) + 'px';
            flake.style.opacity = Math.random();
            flake.style.animationDuration = duration + 's';
            snowContainer.appendChild(flake);
            setTimeout(() => flake.remove(), duration * 1000);
        }, 120);
    }

    createSnow();
});
