// ─── Setup Button ───
const button = document.createElement("button");
button.id = "smart-shield-btn";
button.innerText = "🛡 Analyze Messages";
document.body.appendChild(button);

button.addEventListener("click", function () {
    try {
        analyzeCurrentConversation();
    } catch (err) {
        alert("SmartShield Error: " + err.message);
        console.error("[SmartShield]", err);
    }
});

// ─── Keyword Rules (fallback) ───
const rules = {
    appearance: ["beautiful", "cute", "gorgeous", "pretty", "hot", "attractive", "sexy", "stunning"],
    dating: ["date", "single", "boyfriend", "girlfriend", "wife", "husband", "marry", "crush", "love", "relationship"],
    personalInterest: ["wyd", "what are you doing", "what are you up to", "tonight", "this evening", "weekend plans", "where do you live", "how old are you"],
    platformMove: ["whatsapp", "instagram", "snapchat", "telegram", "phone number", "call me", "text me"],
    meetup: ["meet up", "hang out", "coffee sometime", "drinks", "go out", "dinner"],
    manipulation: ["why are you ignoring me", "missed you", "thinking about you", "reply please", "don't ignore me"]
};

// ─── API Key Management ───
function getApiKey() {
    return new Promise(function (resolve) {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
            chrome.storage.local.get("openai_api_key", function (data) {
                resolve(data.openai_api_key || null);
            });
        } else {
            console.warn("[SmartShield] chrome.storage not available, falling back to localStorage");
            resolve(localStorage.getItem("openai_api_key") || null);
        }
    });
}

function saveApiKey(key) {
    return new Promise(function (resolve) {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ openai_api_key: key }, resolve);
        } else {
            localStorage.setItem("openai_api_key", key);
            resolve();
        }
    });
}

async function promptForApiKey() {
    var key = prompt(
        "🔑 Enter your OpenAI API Key\n\n" +
        "This is used to analyze messages with GPT.\n" +
        "Your key is stored locally and never shared.\n\n" +
        "Get one at: https://platform.openai.com/api-keys"
    );
    if (key && key.trim().startsWith("sk-")) {
        await saveApiKey(key.trim());
        return key.trim();
    }
    return null;
}

// ─── Shared Database Setup (Configurable Firebase RTDB) ───
async function getDbUrl() {
    return new Promise(function (resolve) {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
            chrome.storage.local.get("firebase_db_url", function (data) {
                resolve(data.firebase_db_url || "https://smart-shield-2309c-default-rtdb.asia-southeast1.firebasedatabase.app");
            });
        } else {
            resolve(localStorage.getItem("firebase_db_url") || "https://smart-shield-2309c-default-rtdb.asia-southeast1.firebasedatabase.app");
        }
    });
}

async function saveDbUrl(url) {
    return new Promise(function (resolve) {
        if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
            chrome.storage.local.set({ firebase_db_url: url }, resolve);
        } else {
            localStorage.setItem("firebase_db_url", url);
            resolve();
        }
    });
}

async function promptForDbUrl() {
    var url = prompt(
        "🗄️ Enter your Firebase Realtime Database URL\n\n" +
        "To host a shared database, create a free Firebase Realtime Database project with public read/write rules.\n\n" +
        "Format: https://<your-project>-default-rtdb.firebaseio.com"
    );
    if (url && url.trim().startsWith("https://")) {
        let cleanUrl = url.trim();
        if (cleanUrl.endsWith("/")) {
            cleanUrl = cleanUrl.slice(0, -1);
        }
        await saveDbUrl(cleanUrl);
        return cleanUrl;
    }
    return null;
}

// Extract username/identifier from active LinkedIn messaging thread
function getParticipantUsername() {
    const selectors = [
        ".msg-entity-lockup__link",
        ".msg-thread__link-text",
        ".msg-conversation-listitem__link",
        "a[href*='/in/']"
    ];

    // Check main active message panel first
    const activePanel = document.querySelector(".msg-convo-wrapper, .msg-thread, .messaging-thread");
    if (activePanel) {
        for (const selector of selectors) {
            const el = activePanel.querySelector(selector);
            if (el && el.getAttribute("href")) {
                const username = extractUsername(el.getAttribute("href"));
                if (username) return username;
            }
        }
    }

    // Fallback: search anywhere on page
    for (const selector of selectors) {
        const el = document.querySelector(selector);
        if (el && el.getAttribute("href")) {
            const username = extractUsername(el.getAttribute("href"));
            if (username) return username;
        }
    }
    return null;
}

function extractUsername(href) {
    if (!href) return null;
    const match = href.match(/\/in\/([^\/\?#]+)/);
    return match ? match[1].trim() : null;
}

// SHA-256 Hash using Web Crypto API
async function hashUsername(username) {
    if (!username) return null;
    try {
        if (typeof crypto === "undefined" || !crypto.subtle) {
            console.warn("[SmartShield] Crypto API not available. Using simple hash fallback.");
            return simpleHash(username);
        }
        const msgBuffer = new TextEncoder().encode(username.toLowerCase());
        const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map(b => b.toString(16).padStart(2, "0")).join("");
        return hashHex;
    } catch (e) {
        console.error("[SmartShield] Hashing failed, fallback used:", e);
        return simpleHash(username);
    }
}

// Simple fallback non-cryptographic hash in case Web Crypto is not available
function simpleHash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
        const char = str.charCodeAt(i);
        hash = (hash << 5) - hash + char;
        hash |= 0;
    }
    return "fallback_" + Math.abs(hash).toString(16);
}

async function checkDatabase(hashedUsername) {
    if (!hashedUsername) return null;
    const dbUrl = await getDbUrl();
    if (!dbUrl) {
        console.warn("[SmartShield] Database URL not configured.");
        return null;
    }
    try {
        const response = await fetch(`${dbUrl}/flagged_users/${hashedUsername}.json`);
        if (!response.ok) return null;
        return await response.json();
    } catch (err) {
        console.error("[SmartShield] DB Check Error:", err);
        return null;
    }
}

async function reportToDatabase(hashedUsername, reason) {
    if (!hashedUsername) return { success: false, error: "No username detected" };

    let dbUrl = await getDbUrl();
    if (!dbUrl) {
        dbUrl = await promptForDbUrl();
    }
    if (!dbUrl) {
        return { success: false, error: "Database URL not configured." };
    }

    try {
        const currentData = await checkDatabase(hashedUsername);
        const count = (currentData?.reports_count || 0) + 1;
        const reasons = currentData?.reasons || [];
        if (reason && !reasons.includes(reason)) {
            reasons.push(reason);
        }

        const response = await fetch(`${dbUrl}/flagged_users/${hashedUsername}.json`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                reports_count: count,
                last_reported: Date.now(),
                reasons: reasons.slice(-10)
            })
        });
        if (!response.ok) {
            const statusText = response.statusText || "";
            const text = await response.text().catch(() => "");
            return { success: false, error: `HTTP ${response.status} ${statusText}: ${text}` };
        }
        return { success: true };
    } catch (err) {
        console.error("[SmartShield] DB Report Error:", err);
        return { success: false, error: err.message || "Network request failed" };
    }
}

// ─── Main Analysis ───
async function analyzeCurrentConversation() {
    try {
        if (!window.location.href.includes("/messaging/")) {
            alert("⚠️ Please open a LinkedIn messaging conversation first.");
            return;
        }

        // Grab all visible text from the page
        var pageText = document.body.innerText;
        if (!pageText || pageText.trim().length < 20) {
            alert("⚠️ Could not read any text from the page.");
            return;
        }

        // Show loading state
        showLoading();

        // Check database status for the participant
        let dbInfo = null;
        let hashed = null;
        try {
            const username = getParticipantUsername();
            hashed = await hashUsername(username);
            if (hashed) {
                dbInfo = await checkDatabase(hashed);
            }
        } catch (dbErr) {
            console.warn("[SmartShield] DB lookup failed, proceeding anyway:", dbErr);
        }

        // Try OpenAI API first
        var apiKey = null;
        try {
            apiKey = await getApiKey();
        } catch (keyErr) {
            console.error("[SmartShield] Storage API error retrieving key:", keyErr);
        }

        if (!apiKey) {
            try {
                apiKey = await promptForApiKey();
            } catch (promptErr) {
                console.error("[SmartShield] API Key prompt error:", promptErr);
            }
        }

        if (apiKey) {
            try {
                var aiResult = await analyzeWithOpenAI(pageText, apiKey);
                showResult(aiResult.score, aiResult.label, aiResult.intent, aiResult.reason, true, dbInfo, hashed);
                return;
            } catch (err) {
                console.error("[SmartShield] OpenAI error:", err);
                // If API key is invalid, clear it
                if (err.message.includes("401") || err.message.includes("invalid")) {
                    try {
                        await saveApiKey("");
                    } catch (saveErr) { }
                    alert("⚠️ OpenAI API key is invalid or request failed. Falling back to keyword analysis.\n\nClick again to enter a new key.");
                }
            }
        }

        // Fallback to keyword analysis
        var result = smartAnalyze(pageText);
        showResult(result.score, result.label, result.intent, result.reason, false, dbInfo, hashed);
    } catch (globalErr) {
        console.error("[SmartShield] Global execution error:", globalErr);
        removeExisting();
        alert("⚠️ SmartShield Error occurred during analysis. Details logged to DevTools console.");
    }
}

// ─── OpenAI GPT Analysis ───
async function analyzeWithOpenAI(pageText, apiKey) {
    // Trim text to avoid hitting token limits (keep last ~3000 chars = most recent messages)
    var trimmedText = pageText.length > 4000 ? pageText.slice(-4000) : pageText;

    var response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": "Bearer " + apiKey
        },
        body: JSON.stringify({
            model: "gpt-4o-mini",
            messages: [
                {
                    role: "system",
                    content: "You are a STRICT LinkedIn message safety analyzer protecting women from creepy, inappropriate, or unprofessional messages on LinkedIn. You must be VERY skeptical and flag anything that is not purely professional.\n\nIMPORTANT: LinkedIn is a PROFESSIONAL platform. Any message that is not strictly about work, jobs, business, or professional collaboration should be flagged.\n\nRED FLAGS (score 0-49, label Inappropriate):\n- Any compliments about appearance, looks, beauty, attractiveness\n- Romantic or flirty language, pickup lines, or love interests\n- Asking to meet for coffee/drinks/dinner in a personal context\n- Requests to move to WhatsApp, Instagram, Snapchat, phone number\n- Manipulation: guilt-tripping, love-bombing, pressure, \"why aren't you replying\"\n- Overly personal questions: age, relationship status, where you live\n- Excessive emojis (hearts, kisses, winks) in a professional context\n- Unsolicited personal compliments disguised as networking\n\nYELLOW FLAGS (score 50-79, label Suspicious):\n- Messages that START professional but drift to personal topics\n- Overly familiar tone from strangers (\"hey beautiful\", \"hi dear\")\n- Subtle flirting disguised as friendliness\n- Asking personal questions not relevant to work\n- Repeatedly messaging without professional reason\n- Using professional pretexts to get personal attention\n\nGREEN (score 80-100, label Professional):\n- ONLY for messages that are strictly about jobs, projects, business, industry, skills, hiring, collaboration, or professional advice\n\nBIAS: When in doubt, flag it. It is BETTER to warn about a borderline message than to miss a creepy one. Be protective.\n\nRespond with ONLY valid JSON:\n{\"score\": <0-100>, \"label\": \"<Professional|Suspicious|Inappropriate>\", \"intent\": \"<detected intent>\", \"reason\": \"<brief explanation of specific concerning phrases>\"}\n\nIgnore LinkedIn UI text (navigation, buttons, sidebar). Focus ONLY on the actual conversation messages between users."
                },
                {
                    role: "user",
                    content: "Analyze this LinkedIn conversation for safety. Identify the actual messages (ignore UI elements) and evaluate whether they are professionally appropriate. Be strict:\n\n" + trimmedText
                }
            ],
            temperature: 0.2,
            max_tokens: 300
        })
    });

    if (!response.ok) {
        var errorText = await response.text();
        throw new Error("API " + response.status + ": " + errorText);
    }

    var data = await response.json();
    var content = data.choices[0].message.content.trim();

    // Parse JSON from response (handle markdown code blocks)
    var jsonStr = content;
    if (content.includes("```")) {
        var match = content.match(/```(?:json)?\s*([\s\S]*?)```/);
        if (match) jsonStr = match[1].trim();
    }

    var parsed = JSON.parse(jsonStr);
    return {
        score: Math.max(0, Math.min(100, parsed.score || 0)),
        label: parsed.label || "Unknown",
        intent: parsed.intent || "Unknown",
        reason: parsed.reason || "No details provided."
    };
}

// ─── Keyword Analysis (fallback) ───
function smartAnalyze(text) {
    var lower = text.toLowerCase();
    var score = 100;
    var triggers = [];
    var intent = "Professional Networking";

    rules.appearance.forEach(function (word) {
        if (lower.includes(word)) { score -= 10; triggers.push(word); intent = "Romantic Interest"; }
    });
    rules.dating.forEach(function (word) {
        if (lower.includes(word)) { score -= 20; triggers.push(word); intent = "Romantic Interest"; }
    });
    rules.personalInterest.forEach(function (word) {
        if (lower.includes(word)) { score -= 15; triggers.push(word); if (intent === "Professional Networking") intent = "Personal Interest"; }
    });
    rules.platformMove.forEach(function (word) {
        if (lower.includes(word)) { score -= 25; triggers.push(word); intent = "Off-Platform Escalation"; }
    });
    rules.meetup.forEach(function (word) {
        if (lower.includes(word)) { score -= 20; triggers.push(word); intent = "Meeting Request"; }
    });
    rules.manipulation.forEach(function (word) {
        if (lower.includes(word)) { score -= 25; triggers.push(word); intent = "Manipulative Behavior"; }
    });

    if (score < 0) score = 0;

    var label = "Professional";
    if (score < 40) label = "Inappropriate";
    else if (score < 80) label = "Suspicious";

    return {
        score: score,
        label: label,
        intent: intent,
        reason: triggers.length > 0
            ? "Detected: " + triggers.join(", ")
            : "No suspicious behavior detected."
    };
}

// ─── UI ───
function showLoading() {
    removeExisting();
    var div = document.createElement("div");
    div.id = "smart-shield-result";
    div.innerHTML =
        "<h2>🛡 Smart Shield</h2>" +
        "<p>⏳ Analyzing with AI...</p>";
    document.body.appendChild(div);
}

function showResult(score, label, intent, reason, isAI, dbInfo, hashedUsername) {
    removeExisting();

    var div = document.createElement("div");
    div.id = "smart-shield-result";

    var scoreClass = "good";
    if (score < 40) scoreClass = "danger";
    else if (score < 80) scoreClass = "warning";

    var emoji = "✅";
    if (label === "Suspicious") emoji = "⚠️";
    if (label === "Inappropriate") emoji = "🚩";

    var badge = isAI ? " <span style='font-size:11px;background:#10a37f;color:white;padding:2px 6px;border-radius:4px;'>GPT</span>" : " <span style='font-size:11px;background:#888;color:white;padding:2px 6px;border-radius:4px;'>Keywords</span>";

    // Community Database Warning Block
    var dbHtml = "";
    if (dbInfo && dbInfo.reports_count > 0) {
        var reasonsText = dbInfo.reasons ? dbInfo.reasons.join(", ") : "Unprofessional behavior";
        dbHtml = `
            <div style="margin-top: 12px; padding: 10px; background: #fee2e2; border-left: 4px solid #ef4444; border-radius: 4px; font-size: 13px; text-align: left;">
                <strong style="color: #991b1b;">⚠️ Community Warning</strong><br/>
                This user has been flagged <strong>${dbInfo.reports_count} time(s)</strong> by the community.<br/>
                <span style="font-size: 12px; color: #7f1d1d;">Reasons: ${reasonsText}</span>
            </div>
        `;
    } else {
        dbHtml = `
            <div style="margin-top: 12px; font-size: 13px; color: #166534; background: #f0fdf4; padding: 8px; border-radius: 4px; text-align: left; border: 1px solid #bbf7d0;">
                🛡️ No reports in community database.
            </div>
        `;
    }

    // Report button for suspicious/inappropriate matches
    var reportBtnHtml = "";
    if (hashedUsername && (label === "Suspicious" || label === "Inappropriate")) {
        reportBtnHtml = `
            <button id="ss-report-btn" style="margin-top: 12px; width: 100%; padding: 10px; background: #dc2626; color: white; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; font-size: 14px; transition: background 0.2s;">
                🚨 Report to Community DB
            </button>
        `;
    }

    div.innerHTML =
        "<h2>🛡 Smart Shield" + badge + "</h2>" +
        "<p>Score: <span class='" + scoreClass + "'>" + score + "/100</span></p>" +
        "<p>Status: <strong>" + emoji + " " + label + "</strong></p>" +
        "<p>Intent: <strong>" + intent + "</strong></p>" +
        "<p>" + reason + "</p>" +
        dbHtml +
        reportBtnHtml +
        "<div style='margin-top:14px; border-top: 1px solid #eee; padding-top: 8px; display: flex; justify-content: space-between;'>" +
        "<span style='font-size:11px;color:#888;cursor:pointer;' id='ss-change-key'>🔑 API Key</span>" +
        "<span style='font-size:11px;color:#888;cursor:pointer;' id='ss-change-db'>🗄️ DB URL</span>" +
        "</div>";

    document.body.appendChild(div);

    // Add click handler for changing API key
    var changeKeyBtn = document.getElementById("ss-change-key");
    if (changeKeyBtn) {
        changeKeyBtn.addEventListener("click", async function () {
            await promptForApiKey();
            alert("✅ API key updated!");
        });
    }

    // Add click handler for changing DB URL
    var changeDbBtn = document.getElementById("ss-change-db");
    if (changeDbBtn) {
        changeDbBtn.addEventListener("click", async function () {
            await promptForDbUrl();
            alert("✅ Database URL updated!");
            analyzeCurrentConversation();
        });
    }

    // Add click handler for reporting creep
    var reportBtn = document.getElementById("ss-report-btn");
    if (reportBtn) {
        reportBtn.addEventListener("click", async function () {
            var reasonInput = prompt("Briefly describe why you are flagging this person (e.g. unsolicited compliments, asking to move to whatsapp):");
            if (reasonInput !== null) {
                var cleanReason = reasonInput.trim() || "Unprofessional/creepy messages";
                reportBtn.disabled = true;
                reportBtn.innerText = "Submitting Report...";
                var result = await reportToDatabase(hashedUsername, cleanReason);
                if (result.success) {
                    alert("✅ User reported to the community database. Thank you!");
                    analyzeCurrentConversation();
                } else {
                    alert("❌ Failed to submit report.\nError: " + result.error + "\n\nPlease check your console or network configuration.");
                    reportBtn.disabled = false;
                    reportBtn.innerText = "🚨 Report to Community DB";
                }
            }
        });
    }
}

function removeExisting() {
    var old = document.getElementById("smart-shield-result");
    if (old) old.remove();
}