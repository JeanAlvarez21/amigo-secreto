document.addEventListener('DOMContentLoaded', () => {
    // --- CONFIG ---
    // Dominio público para compartir. Las URLs propias de cada despliegue de Vercel
    // (amigo-secreto11-xxxx-....vercel.app) piden iniciar sesión, así que en Vercel
    // los links siempre apuntan al dominio de producción. En local se usa el actual.
    // (Va arriba del todo: si se declara más abajo, al recargar con un sorteo guardado
    // se usa antes de existir y rompe el resto de la página.)
    const PUBLIC_ORIGIN = 'https://amigo-secreto11.vercel.app';
    function getShareOrigin() {
        return window.location.hostname.endsWith('.vercel.app')
            ? PUBLIC_ORIGIN
            : window.location.origin;
    }

    // Nombre que sale en el pie del certificado
    const EVENT_NAME = 'PapuReunion';

    // Año de la Navidad en curso: de enero a junio cuenta como la Navidad anterior
    // (un certificado regenerado en enero de 2027 sigue diciendo 2026).
    // Misma regla que en api/generate.js.
    function getChristmasYear(date = new Date()) {
        return date.getMonth() < 6 ? date.getFullYear() - 1 : date.getFullYear();
    }

    // Link compartible que solo muestra la sección de certificados
    function getCertificateLink(friendName) {
        const url = `${getShareOrigin()}/?certificado`;
        return friendName ? `${url}&para=${encodeURIComponent(friendName)}` : url;
    }

    // --- STATE ---
    let participants = [];
    let matches = null;         // [{ giver, receiver }] o null si aún no hay sorteo
    let changed = new Set();    // Personas cuyo link cambió y hay que (re)enviar
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('token');

    // DOM Elements
    const setupView = document.getElementById('setup-view');
    const revealView = document.getElementById('reveal-view');
    const errorView = document.getElementById('error-view');
    const nameInput = document.getElementById('name-input');
    const addBtn = document.getElementById('add-btn');
    const participantsList = document.getElementById('participants-list');
    const drawBtn = document.getElementById('draw-btn');
    const resultsArea = document.getElementById('results-area');
    const linksList = document.getElementById('links-list');
    const drawNotice = document.getElementById('draw-notice');

    // --- INIT ---
    loadState(); // Restaurar desde localStorage

    if (token) {
        initRevealMode(token);
    } else if (urlParams.has('certificado')) {
        initCertificateMode();
    } else {
        initSetupMode();
        initCertificateShare();
        // Si la lista se editó con una versión anterior de la app (sin actualizar el
        // sorteo), se ajusta el sorteo guardado a la lista actual.
        reconcileDraw();
        saveState();
        renderParticipants();
        updateDrawButton();
        renderResults();
    }

    // --- SETUP MODE FUNCTIONS ---
    function initSetupMode() {
        setupView.classList.remove('hidden');

        addBtn.addEventListener('click', addParticipant);
        drawBtn.addEventListener('click', performDraw);
    }

    function addParticipant() {
        const name = nameInput.value.trim();
        if (!name) return;

        if (participants.includes(name)) {
            alert('¡Ese nombre ya existe!');
            return;
        }

        participants.push(name);
        if (matches) insertIntoDraw(name); // Ya hubo sorteo: se mete sin re-sortear a todos

        saveState();
        renderParticipants();
        nameInput.value = '';
        updateDrawButton();
        renderResults();
    }

    function renderParticipants() {
        participantsList.innerHTML = '';
        participants.forEach((name, index) => {
            const li = document.createElement('li');
            li.className = 'list-item';

            const label = document.createElement('span');
            label.textContent = ` 🎅 ${name}`;

            const removeBtn = document.createElement('button');
            removeBtn.className = 'remove-btn';
            removeBtn.title = `Quitar a ${name}`;
            removeBtn.innerHTML = '&times;';
            removeBtn.addEventListener('click', () => removeParticipant(index));

            li.append(label, removeBtn);
            participantsList.appendChild(li);
        });
    }

    function removeParticipant(index) {
        const name = participants[index];

        if (matches && participants.length - 1 < 3) {
            const ok = confirm('Con menos de 3 personas no se puede mantener el sorteo: se borrarán los links generados. ¿Continuar?');
            if (!ok) return;
        }

        participants.splice(index, 1);
        if (matches) {
            if (participants.length < 3) clearDraw();
            else removeFromDraw(name);
        }

        saveState();
        renderParticipants();
        updateDrawButton();
        renderResults();
    }

    function updateDrawButton() {
        drawBtn.classList.remove('hidden');
        drawBtn.disabled = participants.length < 3;
        drawBtn.textContent = matches ? '🎲 Volver a sortear a todos' : '🎲 Realizar Sorteo';
    }

    // --- AJUSTES DEL SORTEO SIN RE-SORTEAR A TODOS ---
    // Se mete a la persona nueva en una pareja al azar: A→B pasa a A→Nuevo→B.
    // Solo cambian 2 links: el de A y el de la persona nueva.
    function insertIntoDraw(name) {
        const pair = matches[Math.floor(Math.random() * matches.length)];
        const receiver = pair.receiver;
        pair.receiver = name;
        matches.push({ giver: name, receiver });
        changed.add(pair.giver);
        changed.add(name);
    }

    // Se saca a la persona X: quien le regalaba a X (W) pasa a regalarle a quien
    // X le regalaba (Y). Solo cambia el link de W.
    function removeFromDraw(name) {
        const out = matches.find(m => m.giver === name);      // X → Y
        const into = matches.find(m => m.receiver === name);  // W → X
        matches = matches.filter(m => m.giver !== name);
        changed.delete(name);
        if (!out || !into) return;

        if (into.giver !== out.receiver) {
            into.receiver = out.receiver;
            changed.add(into.giver);
        } else {
            // W y X se regalaban entre sí: W quedaría regalándose a sí mismo.
            // Se mete a W en otra pareja al azar: A→B pasa a A→W→B.
            const w = into.giver;
            const others = matches.filter(m => m.giver !== w);
            const pair = others[Math.floor(Math.random() * others.length)];
            into.receiver = pair.receiver;
            pair.receiver = w;
            changed.add(pair.giver);
            changed.add(w);
        }
    }

    // Ajusta el sorteo guardado a la lista actual de participantes
    function reconcileDraw() {
        if (!matches) return;
        if (participants.length < 3) {
            clearDraw();
            return;
        }
        const givers = matches.map(m => m.giver);
        givers.filter(g => !participants.includes(g)).forEach(removeFromDraw);
        participants.filter(p => !givers.includes(p)).forEach(insertIntoDraw);

        if (!isValidDraw()) clearDraw(); // Datos corruptos: mejor volver a sortear
    }

    // Cada participante da y recibe exactamente una vez, y nadie se regala a sí mismo
    function isValidDraw() {
        if (!matches || matches.length !== participants.length) return false;
        const givers = new Set(matches.map(m => m.giver));
        const receivers = new Set(matches.map(m => m.receiver));
        return participants.every(p => givers.has(p) && receivers.has(p))
            && matches.every(m => m.giver !== m.receiver);
    }

    function clearDraw() {
        matches = null;
        changed.clear();
    }

    function performDraw() {
        if (participants.length < 3) return;

        const hadDraw = Boolean(matches);
        if (hadDraw) {
            const ok = confirm('Esto vuelve a sortear a TODOS y cambia todos los links. Los links que ya enviaste mostrarán la asignación anterior, así que tendrás que reenviar todos. ¿Continuar?');
            if (!ok) return;
        }

        // Algoritmo de emparejamiento aleatorio verdadero (Derangement)
        // Garantiza: nadie se regala a sí mismo + asignación completamente aleatoria

        let newMatches = [];
        let attempts = 0;
        const maxAttempts = 1000; // Prevenir bucle infinito

        while (attempts < maxAttempts) {
            attempts++;
            newMatches = [];

            // Crear lista de receptores disponibles (copia mezclada)
            let receivers = [...participants];

            // Mezclar varias veces para más aleatoriedad
            for (let round = 0; round < 3; round++) {
                for (let i = receivers.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [receivers[i], receivers[j]] = [receivers[j], receivers[i]];
                }
            }

            let valid = true;
            let usedReceivers = new Set();

            // Asignar aleatoriamente cada giver a un receiver disponible
            for (let i = 0; i < participants.length; i++) {
                const giver = participants[i];

                // Buscar un receiver válido (no es el mismo giver, no está usado)
                let receiverIndex = -1;
                for (let j = 0; j < receivers.length; j++) {
                    if (receivers[j] !== giver && !usedReceivers.has(receivers[j])) {
                        receiverIndex = j;
                        break;
                    }
                }

                // Si no encontramos receptor válido, reintentar todo
                if (receiverIndex === -1) {
                    valid = false;
                    break;
                }

                const receiver = receivers[receiverIndex];
                usedReceivers.add(receiver);
                receivers.splice(receiverIndex, 1);
                newMatches.push({ giver, receiver });
            }

            // Si todos tienen asignación válida, salir del bucle
            if (valid && newMatches.length === participants.length) {
                console.log(`✅ Sorteo completado en ${attempts} intento(s)`);
                break;
            }
        }

        // Verificación final: mezclar el orden de los matches para más aleatoriedad en la visualización
        for (let i = newMatches.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [newMatches[i], newMatches[j]] = [newMatches[j], newMatches[i]];
        }

        matches = newMatches;
        // En un re-sorteo cambian todos los links: se marcan todos para reenviar
        changed = hadDraw ? new Set(participants) : new Set();

        saveState();
        updateDrawButton();
        renderResults();
    }

    function renderResults() {
        if (!matches) {
            resultsArea.classList.add('hidden');
            linksList.innerHTML = '';
            return;
        }

        resultsArea.classList.remove('hidden');
        linksList.innerHTML = '';

        if (changed.size > 0) {
            drawNotice.textContent = `Hay ${changed.size} link(s) nuevo(s) marcados con 🔄: envíalos. ` +
                'Si esa persona ya tenía un link, avísale que use el nuevo (el anterior muestra la asignación vieja). ' +
                'Los demás links siguen sirviendo.';
            drawNotice.classList.remove('hidden');
        } else {
            drawNotice.classList.add('hidden');
        }

        matches.forEach(match => {
            const token = generateToken(match);
            const link = `${getShareOrigin()}${window.location.pathname}?token=${token}`;
            const encodedMsg = encodeURIComponent(`Hola ${match.giver}! 🎄\nAquí tienes tu link para descubrir tu Amigo Secreto:\n${link}\n\n¡No le digas a nadie! 🤫`);
            const waLink = `https://wa.me/?text=${encodedMsg}`;
            const isChanged = changed.has(match.giver);

            const li = document.createElement('li');
            li.className = 'list-item';

            const label = document.createElement('span');
            label.append('Para ');
            const strong = document.createElement('strong');
            strong.textContent = match.giver;
            label.append(strong);
            if (isChanged) {
                const badge = document.createElement('span');
                badge.className = 'badge-new';
                badge.textContent = '🔄 Link nuevo';
                label.append(' ', badge);
            }

            const actions = document.createElement('div');
            actions.className = 'link-actions';

            const wa = document.createElement('a');
            wa.href = waLink;
            wa.target = '_blank';
            wa.className = 'btn-whatsapp';
            wa.title = 'Enviar por WhatsApp';
            wa.innerHTML = '<i class="fab fa-whatsapp"></i>';
            wa.addEventListener('click', () => markSent(match.giver));

            const copyBtn = document.createElement('button');
            copyBtn.className = 'btn-copy';
            copyBtn.title = 'Copiar Link';
            copyBtn.innerHTML = '<i class="fas fa-copy"></i>';
            copyBtn.addEventListener('click', () => copyLink(link, copyBtn, match.giver));

            actions.append(wa, copyBtn);
            li.append(label, actions);
            linksList.appendChild(li);
        });
    }

    // Link compartible de certificados (área del organizador)
    function initCertificateShare() {
        const link = getCertificateLink();
        const msg = `🎄 Link para generar o regenerar el certificado de tu Amigo Secreto:\n${link}`;
        document.getElementById('cert-share-url').textContent = link.replace(/^https?:\/\//, '');
        document.getElementById('cert-share-wa').href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
        const copyBtn = document.getElementById('cert-share-copy');
        copyBtn.addEventListener('click', () => copyLink(link, copyBtn));
    }

    // Al enviar o copiar un link marcado, se quita la marca 🔄
    function markSent(giver) {
        if (!changed.has(giver)) return;
        changed.delete(giver);
        saveState();
        // Esperar un momento para no cortar la animación del botón ni el click del enlace
        setTimeout(renderResults, 1500);
    }

    function copyLink(text, btn, giver) {
        navigator.clipboard.writeText(text).then(() => {
            const originalHTML = btn.innerHTML;

            btn.innerHTML = '<i class="fas fa-check"></i> Copiado';
            btn.classList.add('copied');

            setTimeout(() => {
                btn.innerHTML = originalHTML;
                btn.classList.remove('copied');
            }, 1400);

            if (giver) markSent(giver);
        });
    }

    // --- PERSISTENCE ---
    function saveState() {
        localStorage.setItem('as_participants', JSON.stringify(participants));
        if (matches) {
            localStorage.setItem('as_matches', JSON.stringify(matches));
            localStorage.setItem('as_changed', JSON.stringify([...changed]));
        } else {
            localStorage.removeItem('as_matches');
            localStorage.removeItem('as_changed');
        }
    }

    function loadState() {
        try {
            participants = JSON.parse(localStorage.getItem('as_participants')) || [];
            matches = JSON.parse(localStorage.getItem('as_matches')) || null;
            changed = new Set(JSON.parse(localStorage.getItem('as_changed')) || []);
        } catch (e) {
            participants = [];
            matches = null;
            changed = new Set();
        }
    }

    // Botón para borrar todo y empezar de cero
    const resetBtn = document.getElementById('reset-btn');
    if (resetBtn) {
        resetBtn.classList.remove('hidden');
        resetBtn.addEventListener('click', () => {
            if (confirm('¿Seguro que quieres borrar todo y empezar de cero?')) {
                localStorage.removeItem('as_participants');
                localStorage.removeItem('as_matches');
                localStorage.removeItem('as_changed');
                location.reload();
            }
        });
    }

    // --- TOKEN LOGIC ---
    function generateToken(matchData) {
        // matchData = { giver: "A", receiver: "B" }
        // Base64 "URL-safe" sobre UTF-8: sin "+", "/" ni "=" que se rompen en la URL
        // (un "+" se lee como espacio) y admite tildes, ñ y emojis en los nombres.
        const payload = JSON.stringify(matchData);
        const bytes = new TextEncoder().encode(payload);
        const binary = Array.from(bytes, b => String.fromCharCode(b)).join('');
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function decodeToken(token) {
        try {
            // Acepta tokens nuevos (URL-safe) y antiguos (btoa normal, donde el "+"
            // pudo llegar convertido en espacio)
            let b64 = token.replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/');
            b64 += '='.repeat((4 - (b64.length % 4)) % 4);
            const binary = atob(b64);
            const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
            let payload;
            try {
                payload = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
            } catch (e) {
                payload = binary; // Token antiguo con nombres en Latin-1 (ej. "José")
            }
            return JSON.parse(payload);
        } catch (e) {
            return null;
        }
    }

    // --- REVEAL MODE FUNCTIONS ---
    function initRevealMode(token) {
        const data = decodeToken(token);
        if (!data || !data.giver || !data.receiver) {
            errorView.classList.remove('hidden');
            return;
        }

        // HIDE ADMIN INTERFACE
        setupView.classList.add('hidden'); // CRITICAL FIX: Hide setup view
        resultsArea.classList.add('hidden'); // Also hide results if they were somehow visible

        revealView.classList.remove('hidden');
        document.getElementById('recipient-greeting').textContent = `¡Hola ${data.giver}! 🎄`;
        document.getElementById('match-name').textContent = data.receiver;
        document.getElementById('cert-later-link').href = getCertificateLink(data.receiver);

        // Initialize hover animation
        const floatAnim = anime({
            targets: '#gift-box',
            translateY: [0, -10],
            rotate: [0, 5, 0, -5, 0],
            duration: 2000,
            loop: true,
            easing: 'easeInOutSine'
        });

        document.getElementById('reveal-btn').addEventListener('click', () => {
            const giftBox = document.getElementById('gift-box');
            const finalReveal = document.getElementById('final-reveal');

            // STOP CSS ANIMATION to prevent jitter
            giftBox.style.animation = 'none';
            floatAnim.pause(); // Stop the anime.js loop

            // ANIMATION WITH ANIME.JS
            anime({
                targets: '.lid', // Now contains the bow
                translateY: [-5, -200],
                translateX: [0, 50],
                rotate: [0, 45],
                opacity: 0,
                duration: 800,
                easing: 'easeOutExpo'
            });

            anime({
                targets: '.box',
                scale: 1.1,
                translateY: 50,
                duration: 500,
                easing: 'easeOutQuad',
                complete: () => {
                    // Show overlay with fade in
                    finalReveal.classList.remove('hidden');
                    anime({
                        targets: '.reveal-content',
                        scale: [0, 1],
                        opacity: [0, 1],
                        duration: 8000,
                        easing: 'spring(1, 80, 10, 0)'
                    });
                    triggerConfetti();
                }
            });
        });
    }

    // --- FESTIVE EFFECTS (GLOBAL) ---
    function createSnow() {
        const snowContainer = document.getElementById('snow-container');
        // Added circles (●) and festive colors for 'bolitas'
        const shapes = ['❄', '❅', '❆', '•', '●', '★'];
        const colors = ['#FFF', '#FFF', '#FFF', '#f8b229', '#d42426']; // White, Gold, Red

        setInterval(() => {
            if (document.hidden) return; // Save resources
            const flake = document.createElement('div');
            flake.classList.add('snowflake');

            // Random shape
            flake.textContent = shapes[Math.floor(Math.random() * shapes.length)];

            // Random color (mostly white but some ornaments)
            if (Math.random() > 0.8) {
                flake.style.color = colors[Math.floor(Math.random() * colors.length)];
                if (flake.textContent === '●') flake.style.fontSize = '15px'; // Bigger balls
            }

            flake.style.left = Math.random() * 100 + 'vw';

            // Randomize size and speed
            const duration = Math.random() * 3 + 3; // Slower fall (3-6s)
            flake.style.fontSize = (Math.random() * 10 + 10) + 'px';
            flake.style.opacity = Math.random();
            flake.style.animationDuration = duration + 's';

            snowContainer.appendChild(flake);

            setTimeout(() => { flake.remove(); }, duration * 1000);
        }, 80); // Much faster spawning (was 200)
    }

    // --- MUSIC PLAYER ---
    function initMusic() {
        const musicPlayer = document.querySelector('.music-player');
        const audio = document.getElementById('bg-music');
        const musicStatus = document.getElementById('music-status');

        let isPlaying = false;

        // Local Audio Source
        // Use encodeURIComponent for filenames with spaces/special characters
        audio.src = "Arcangel - Jingle Bell, Jingle Bell, Jingle Madafaka (Video Oficial).mp3";
        audio.volume = 0.3;
        audio.currentTime = 20; // Start at 0:35

        const updateUI = (playing) => {
            if (playing) {
                musicStatus.innerHTML = '<i class="fas fa-pause"></i> Pausa';
                musicPlayer.classList.add('playing');
            } else {
                musicStatus.innerHTML = '<i class="fas fa-play"></i> Play';
                musicPlayer.classList.remove('playing');
            }
        };

        const playMusic = () => {
            const playPromise = audio.play();
            if (playPromise !== undefined) {
                playPromise.then(() => {
                    isPlaying = true;
                    updateUI(true);
                }).catch(error => {
                    console.log("Autoplay prevented:", error);
                    // Standard browser behavior: we can't force it without interaction.
                    // But the user didn't want the modal, so we just stay in "Paused" state
                    // until they click the widget.
                });
            }
        };

        // Try to play immediately (might be blocked)
        playMusic();

        // Toggle Button Action
        musicPlayer.addEventListener('click', () => {
            if (isPlaying) {
                audio.pause();
                isPlaying = false;
                updateUI(false);
            } else {
                playMusic();
            }
        });
    }

    function triggerConfetti() {
        const colors = ['#d42426', '#165b33', '#f8b229', '#ffffff'];

        // Confetti lento y suave - una sola fase gradual
        for (let i = 0; i < 50; i++) {
            // Crear con delay escalonado para efecto más natural
            setTimeout(() => {
                const conf = document.createElement('div');
                conf.classList.add('confetti');
                conf.style.left = Math.random() * 100 + 'vw';
                conf.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
                conf.style.animationDuration = (Math.random() * 4 + 6) + 's'; // Lento: 6s a 10s
                conf.style.opacity = '0.8';
                document.body.appendChild(conf);

                // Eliminar después de terminar
                setTimeout(() => conf.remove(), 30000);
            }, i * 80); // Espaciado de 80ms entre cada pieza
        }
    }

    window.handleEnter = (e) => {
        if (e.key === 'Enter') addParticipant();
    }

    // Run Global Effects
    createSnow();
    initMusic();

    // --- CERTIFICATE LOGIC ---
    const paramsBtn = document.getElementById('params-btn');
    const descInput = document.getElementById('desc-words');
    const loadingState = document.getElementById('loading-state');
    const stepForm = document.getElementById('step-form');
    const certModal = document.getElementById('certificate-modal');

    // Cert Elements
    const certAttributes = document.getElementById('cert-attributes'); // The 3 words
    const certName = document.getElementById('cert-name'); // Recipient
    const certDescription = document.getElementById('cert-description'); // AI Text

    // Pie del certificado: nombre del evento + año automático
    document.getElementById('cert-event').textContent = `${EVENT_NAME} ${getChristmasYear()}`;

    // Estado del certificado actual (para "Regenerar" y "Cambiar características")
    let currentRecipient = '';
    let currentWords = '';
    let activeWordsInput = descInput;

    function validateWords(words) {
        if (!words) {
            alert("¡Escribe algo! Al menos una palabra describiendo a tu amigo.");
            return false;
        }
        if (words.split(/\s+/).length > 5) { // Un poco de margen, se piden 1 o 2 características
            alert("Trata de ser conciso (máximo 3 palabras).");
            return false;
        }
        return true;
    }

    // Genera el texto (IA o respaldo local), llena el certificado y lo muestra
    async function showCertificate(recipient, words) {
        currentRecipient = recipient;
        currentWords = words;

        let description;
        try {
            description = await generateDescription(recipient, words);
        } catch (error) {
            // Si la API falla usamos el generador local, sin cortar la experiencia
            console.warn("API Error, switching to local fallback:", error);
            description = generateLocalDescription(recipient, words);
        }

        certAttributes.textContent = words.toUpperCase();
        certName.textContent = recipient;
        certDescription.textContent = `"${description}"`;
        certModal.classList.remove('hidden');
        triggerConfetti();
    }

    // Desde el regalo revelado (link personal del sorteo)
    if (paramsBtn) {
        paramsBtn.addEventListener('click', async () => {
            const words = descInput.value.trim();
            if (!validateWords(words)) return;

            stepForm.classList.add('hidden');
            loadingState.classList.remove('hidden');
            activeWordsInput = descInput;
            try {
                await showCertificate(document.getElementById('match-name').textContent, words);
            } finally {
                loadingState.classList.add('hidden');
                stepForm.classList.remove('hidden');
            }
        });
    }

    // --- MODO CERTIFICADOS (/?certificado) ---
    function initCertificateMode() {
        setupView.classList.add('hidden');
        document.getElementById('certificate-view').classList.remove('hidden');

        const friendInput = document.getElementById('cert-friend-input');
        const wordsInput = document.getElementById('cert-words-input');
        const generateBtn = document.getElementById('cert-generate-btn');
        const loading = document.getElementById('cert-view-loading');

        // Nombre desde el link (?para=) o el último que se usó en este dispositivo
        friendInput.value = urlParams.get('para') || localStorage.getItem('as_cert_friend') || '';
        wordsInput.value = localStorage.getItem('as_cert_words') || '';

        const generate = async () => {
            const name = friendInput.value.trim();
            const words = wordsInput.value.trim();
            if (!name) {
                alert("Escribe el nombre de tu amigo secreto.");
                friendInput.focus();
                return;
            }
            if (!validateWords(words)) {
                wordsInput.focus();
                return;
            }

            localStorage.setItem('as_cert_friend', name);
            localStorage.setItem('as_cert_words', words);

            generateBtn.disabled = true;
            loading.classList.remove('hidden');
            activeWordsInput = wordsInput;
            try {
                await showCertificate(name, words);
            } finally {
                generateBtn.disabled = false;
                loading.classList.add('hidden');
            }
        };

        generateBtn.addEventListener('click', generate);
        [friendInput, wordsInput].forEach(input => input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') generate();
        }));
    }

    // Llamada a la IA (Groq) vía proxy seguro en el backend
    async function generateDescription(name, traits) {
        console.log("Conectando a API segura...");

        const response = await fetch('/api/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, traits })
        });

        if (!response.ok) {
            const errorData = await response.json().catch(() => ({}));
            throw new Error(errorData.error || `Error ${response.status}`);
        }

        const data = await response.json();

        if (!data.description) {
            throw new Error("La API no devolvió descripción");
        }

        return data.description;
    }

    // --- GENERADOR LOCAL AVANZADO (FALLBACK) ---
    // Si la API falla, usamos esto. Tunea esto para que parezca "Inteligente".
    function generateLocalDescription(name, words) {
        const traits = words.split(/[ ,]+/).filter(w => w.length > 2);
        const trait = traits.length > 0 ? traits[Math.floor(Math.random() * traits.length)] : "único"; // Palabra clave del usuario

        // Plantillas Categorizadas para variar el "Sarcasmo"
        const templates = [
            // Pasivo Agresivo
            `Por su impresionante capacidad de ser ${trait} y creer que nadie se da cuenta.`,
            `Por llevar el concepto de ser ${trait} a niveles que la ciencia no puede explicar.`,
            `Por hacer que ser ${trait} parezca un deporte olímpico (y ganar el oro).`,
            `Por esa vibra de ${trait} que, honestamente, ya es parte de su marca personal.`,

            // Sarcasmo Puro
            `¿${trait}? Sí, claro. Digamos que es su "talento especial".`,
            `Reconocimiento por intentar no ser ${trait} este año (y fallar estrepitosamente).`,
            `Por ser consistentemente ${trait} incluso en días festivos. ¡Qué dedicación!`,

            // Absurdo
            `Por sobrevivir ${getChristmasYear()} siendo tan ${trait} sin recibir una sola multa.`,
            `Porque el horóscopo dijo que este año sería ${trait} y vaya que cumplió.`,
            `Por convertir ser ${trait} en todo un estilo de vida.`,

            // Específicos Navideños
            `Por pedir regalo cuando lo único que ofreció fue ser ${trait}.`,
            `Por ser ${trait}, incluso más que el Grinch en lunes por la mañana.`
        ];

        return templates[Math.floor(Math.random() * templates.length)];
    }

    // Print & Close & Regenerate & PDF Download
    document.getElementById('print-btn').addEventListener('click', () => {
        window.print();
    });

    // Descargar PDF
    document.getElementById('download-pdf-btn').addEventListener('click', async () => {
        const element = document.getElementById('printable-cert');
        const recipientName = document.getElementById('cert-name').textContent || 'Certificado';

        // Mostrar feedback
        const btn = document.getElementById('download-pdf-btn');
        const originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generando PDF...';
        btn.disabled = true;

        // Guardar estilos originales
        const originalStyles = element.style.cssText;

        // Aplicar estilos temporales para maximizar el tamaño
        element.style.width = '10.5in';
        element.style.height = '8in';
        element.style.maxWidth = 'none';
        element.style.maxHeight = 'none';
        element.style.margin = '0';

        // Pequeña espera para que los estilos se apliquen
        await new Promise(resolve => setTimeout(resolve, 100));

        const opt = {
            margin: 0.25,
            filename: `Certificado_${recipientName.replace(/\s+/g, '_')}.pdf`,
            image: { type: 'jpeg', quality: 0.95 },
            html2canvas: {
                scale: 2,
                useCORS: true,
                logging: false
            },
            jsPDF: {
                unit: 'in',
                format: 'letter',
                orientation: 'landscape'
            }
        };

        try {
            await html2pdf().set(opt).from(element).save();
        } finally {
            // Restaurar estilos originales
            element.style.cssText = originalStyles;
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    });

    document.getElementById('close-cert').addEventListener('click', () => {
        certModal.classList.add('hidden');
        document.body.classList.remove('modal-open');
    });

    document.getElementById('regen-btn').addEventListener('click', async () => {
        if (!currentRecipient || !currentWords) return;

        const regenBtn = document.getElementById('regen-btn');
        regenBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generando...';
        regenBtn.disabled = true;

        try {
            const newDescription = await generateDescription(currentRecipient, currentWords);
            certDescription.textContent = `"${newDescription}"`;
        } catch (error) {
            console.warn("Regen error:", error);
            const fallbackText = generateLocalDescription(currentRecipient, currentWords);
            certDescription.textContent = `"${fallbackText}"`;
        } finally {
            regenBtn.innerHTML = '<i class="fas fa-sync-alt"></i> Regenerar';
            regenBtn.disabled = false;
        }
    });

    // Cambiar Etiquetas - volver al formulario de entrada
    document.getElementById('edit-tags-btn').addEventListener('click', () => {
        certModal.classList.add('hidden');
        document.body.classList.remove('modal-open');
        // Enfocar el campo de características de donde vino el certificado
        activeWordsInput.focus();
    });

    // Añadir clase modal-open cuando se muestra el certificado
    const originalCertShow = () => {
        document.body.classList.add('modal-open');
    };

    // Observar cuando el modal se muestra
    const certObserver = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            if (mutation.attributeName === 'class') {
                if (!certModal.classList.contains('hidden')) {
                    document.body.classList.add('modal-open');
                }
            }
        });
    });
    certObserver.observe(certModal, { attributes: true });

});
