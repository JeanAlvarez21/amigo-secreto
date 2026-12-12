// Lógica común del certificado: la usan la página principal (regalo revelado)
// y la página independiente de certificados (/certificado).
window.CertCommon = (() => {
    // Nombre que sale en el pie del certificado
    const EVENT_NAME = 'PapuReunion';

    // Año de la Navidad en curso: de enero a junio cuenta como la Navidad anterior
    // (un certificado regenerado en enero de 2027 sigue diciendo 2026).
    // Misma regla que en api/generate.js.
    function getChristmasYear(date = new Date()) {
        return date.getMonth() < 6 ? date.getFullYear() - 1 : date.getFullYear();
    }

    function getEventLabel() {
        return `${EVENT_NAME} ${getChristmasYear()}`;
    }

    // Frase con la IA (Groq) vía el proxy seguro del backend
    async function requestAiPhrase(name, traits) {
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

    // Respaldo local si la IA falla (sin cortar la experiencia)
    function localPhrase(name, traits) {
        const list = traits.split(/\s*(?:,|\s+y\s+)\s*/i).map(t => t.trim()).filter(Boolean);
        const trait = (list.length ? list[Math.floor(Math.random() * list.length)] : 'único').toLowerCase();
        const year = getChristmasYear();

        const templates = [
            `Por ser tan ${trait} que hasta su sombra pidió una orden de alejamiento.`,
            `Por demostrar que ser ${trait} no es una fase, es una condena perpetua.`,
            `Por ser ${trait} con tanta constancia que su psicólogo ya cobra por adelantado.`,
            `Por convertir ser ${trait} en el único logro de su currículum.`,
            `Por ser tan ${trait} que Santa le bloqueó de todas sus redes.`,
            `Por sobrevivir ${year} siendo ${trait}, contra todo pronóstico y contra la voluntad de todos.`,
            `Por ser ${trait} a un nivel en que su familia ya ensaya el discurso del funeral.`,
            `Por ser tan ${trait} que el Grinch le pidió una mentoría.`,
            `Por su compromiso inquebrantable con ser ${trait}, aunque nadie se lo pidió jamás.`,
            `Por seguir siendo ${trait} en Navidad, cuando hasta los villanos se toman vacaciones.`,
            `Por ser ${trait} con tal dedicación que ya tiene reservado su espacio en el infierno, con vista al mar.`,
            `Por recordarnos cada día que ser ${trait} también es una forma de pedir ayuda.`
        ];

        return templates[Math.floor(Math.random() * templates.length)];
    }

    // IA con respaldo local
    async function getPhrase(name, traits) {
        try {
            return await requestAiPhrase(name, traits);
        } catch (error) {
            console.warn("API Error, switching to local fallback:", error);
            return localPhrase(name, traits);
        }
    }

    // Descarga el certificado como PDF (html2pdf)
    async function downloadPdf(element, recipientName, btn) {
        const originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generando PDF...';
        btn.disabled = true;

        // Estilos temporales para maximizar el tamaño
        const originalStyles = element.style.cssText;
        element.style.width = '10.5in';
        element.style.height = '8in';
        element.style.maxWidth = 'none';
        element.style.maxHeight = 'none';
        element.style.margin = '0';

        await new Promise(resolve => setTimeout(resolve, 100));

        const opt = {
            margin: 0.25,
            filename: `Certificado_${(recipientName || 'Certificado').replace(/\s+/g, '_')}.pdf`,
            image: { type: 'jpeg', quality: 0.95 },
            html2canvas: { scale: 2, useCORS: true, logging: false },
            jsPDF: { unit: 'in', format: 'letter', orientation: 'landscape' }
        };

        try {
            await html2pdf().set(opt).from(element).save();
        } finally {
            element.style.cssText = originalStyles;
            btn.innerHTML = originalText;
            btn.disabled = false;
        }
    }

    // Texto <-> base64 URL-safe (UTF-8), para no dejar nombres a la vista en los links
    function encodeParam(text) {
        const binary = Array.from(new TextEncoder().encode(text), b => String.fromCharCode(b)).join('');
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function decodeParam(value) {
        try {
            let b64 = value.replace(/-/g, '+').replace(/_/g, '/');
            b64 += '='.repeat((4 - (b64.length % 4)) % 4);
            const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
            return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } catch (e) {
            return '';
        }
    }

    return {
        EVENT_NAME, getChristmasYear, getEventLabel,
        requestAiPhrase, localPhrase, getPhrase, downloadPdf,
        encodeParam, decodeParam
    };
})();
