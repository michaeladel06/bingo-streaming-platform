const getSharedKey = async (userId1, userId2) => {
    const sortedIds = [userId1, userId2].sort().join(':');
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.digest('SHA-256', enc.encode(sortedIds));
    
    return await crypto.subtle.importKey(
        'raw',
        keyMaterial,
        { name: 'AES-GCM' },
        false,
        ['encrypt', 'decrypt']
    );
};

const arrayBufferToBase64 = (buffer) => {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
};

const base64ToArrayBuffer = (base64) => {
    const binary_string = window.atob(base64);
    const bytes = new Uint8Array(binary_string.length);
    for (let i = 0; i < binary_string.length; i++) {
        bytes[i] = binary_string.charCodeAt(i);
    }
    return bytes.buffer;
};

export const encryptMessage = async (text, userId1, userId2) => {
    if (!text) return text;
    try {
        const key = await getSharedKey(userId1, userId2);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const enc = new TextEncoder();
        
        const encryptedContent = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv: iv },
            key,
            enc.encode(text)
        );
        
        const ivBase64 = arrayBufferToBase64(iv.buffer);
        const encryptedBase64 = arrayBufferToBase64(encryptedContent);
        
        return `E2EE:${ivBase64}:${encryptedBase64}`;
    } catch (e) {
        console.error("Encryption failed", e);
        return text; 
    }
};

export const decryptMessage = async (encryptedText, userId1, userId2) => {
    if (!encryptedText || !encryptedText.startsWith('E2EE:')) {
        return encryptedText;
    }
    try {
        const parts = encryptedText.split(':');
        if (parts.length !== 3) return "🔒 Encrypted Message";
        
        const iv = base64ToArrayBuffer(parts[1]);
        const ciphertext = base64ToArrayBuffer(parts[2]);
        const key = await getSharedKey(userId1, userId2);
        
        const decryptedContent = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: new Uint8Array(iv) },
            key,
            ciphertext
        );
        
        const dec = new TextDecoder();
        return dec.decode(decryptedContent);
    } catch (e) {
        console.error("Decryption failed", e);
        return "🔒 Encrypted Message (Error)";
    }
};
