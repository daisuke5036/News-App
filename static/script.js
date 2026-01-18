const FEEDS = [
    { url: "https://news.yahoo.co.jp/rss/topics/top-picks.xml", source: "Yahoo!", category: "主要", type: "top" },
    { url: "https://www3.nhk.or.jp/rss/news/cat0.xml", source: "NHK", category: "主要", type: "top" },
    { url: "https://www3.nhk.or.jp/rss/news/cat4.xml", source: "NHK", category: "政治", type: "hard" },
    { url: "https://news.yahoo.co.jp/rss/categories/business.xml", source: "Yahoo!", category: "経済", type: "hard" },
    { url: "https://news.yahoo.co.jp/rss/categories/world.xml", source: "Yahoo!", category: "国際", type: "hard" },
    { url: "https://news.yahoo.co.jp/rss/categories/science.xml", source: "Yahoo!", category: "科学", type: "soft" },
    { url: "https://www3.nhk.or.jp/rss/news/cat3.xml", source: "NHK", category: "文化・科学", type: "soft" },
    { url: "https://news.yahoo.co.jp/rss/categories/sports.xml", source: "Yahoo!", category: "スポーツ", type: "soft" },
    { url: "https://news.yahoo.co.jp/rss/categories/life.xml", source: "Yahoo!", category: "くらし", type: "soft" },
    { url: "https://news.yahoo.co.jp/rss/categories/it.xml", source: "Yahoo!", category: "IT", type: "soft" },
    { url: "https://news.yahoo.co.jp/rss/categories/entertainment.xml", source: "Yahoo!", category: "エンタメ", type: "soft" },
    // Asahi - fallback to standard RSS due to browser restrictions
    { url: "https://www.asahi.com/rss/asahi/newsheadlines.rdf", source: "朝日新聞", category: "主要", type: "top" }
];

document.getElementById('refresh-btn').addEventListener('click', loadNews);

// Auto load removed as per user request
// loadNews();

async function loadNews() {
    const btn = document.getElementById('refresh-btn');
    const loading = document.getElementById('loading');
    const grid = document.getElementById('news-grid');

    btn.disabled = true;
    grid.innerHTML = '';
    loading.classList.remove('hidden');

    try {
        const allArticles = await fetchAllFeeds();
        const finalNews = processAndSortNews(allArticles);
        loading.classList.add('hidden');
        renderNews(finalNews);
    } catch (error) {
        console.error('Error:', error);
        loading.classList.add('hidden');
        grid.innerHTML = '<div class="error">エラーが発生しました。時間を置いて再度お試しください。<br>※API制限の可能性があります。</div>';
    } finally {
        btn.disabled = false;
    }
}

async function fetchAllFeeds() {
    // Add cache buster to avoid caching stale feeds
    const timestamp = new Date().getTime();

    const promises = FEEDS.map(async (feed) => {
        try {
            // Use corsproxy.io as a more robust alternative
            // Format: https://corsproxy.io/?url_encoded
            // We append timestamp to the TARGET url to bust cache at the source/proxy
            const targetUrl = feed.url + (feed.url.includes('?') ? '&' : '?') + 't=' + timestamp;
            const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(targetUrl)}`;

            const res = await fetch(proxyUrl);
            if (!res.ok) throw new Error('Network response was not ok');
            const str = await res.text();

            // Parse XML in browser
            const parser = new DOMParser();
            const xmlDoc = parser.parseFromString(str, "text/xml");

            // Check for potential parsing errors
            if (xmlDoc.getElementsByTagName("parsererror").length > 0) {
                throw new Error("XML Parsing Error");
            }

            // Use getElementsByTagName for broader compatibility (RSS 1.0/2.0 / Atom)
            const items = Array.from(xmlDoc.getElementsByTagName("item"));

            return items.map(item => {
                // Helper to get text content safely
                const getText = (tag) => item.getElementsByTagName(tag)[0]?.textContent || "";

                const title = getText("title");
                const link = getText("link");
                const description = getText("description");

                // Try to find image
                let imageUrl = null;
                const enc = item.getElementsByTagName("enclosure")[0];
                if (enc) imageUrl = enc.getAttribute("url");

                // Some feeds (like Asahi?) use media:thumbnail or other tags
                if (!imageUrl) {
                    // Try namespaced tags (modern browsers might handle logic differently)
                    // Simple getElementsByTagName often ignores namespace in XML mode 
                    // so "thumbnail" might catch "media:thumbnail"
                    const media = item.getElementsByTagName("media:thumbnail")[0] || item.getElementsByTagName("thumbnail")[0];
                    if (media) imageUrl = media.getAttribute("url");
                }

                return {
                    title: title,
                    link: link,
                    summary: cleanSummary(description),
                    source: feed.source,
                    category: feed.category,
                    type: feed.type,
                    image: imageUrl
                };
            });
        } catch (e) {
            console.error(`Failed to fetch ${feed.source} (${feed.url})`, e);
            // Fallback for Asahi if XML parsing fails? 
            // Often Asahi RSS is actually RDF and should parse fine as XML.
            return [];
        }
    });

    const results = await Promise.all(promises);
    return results.flat();
}

function cleanSummary(text) {
    // Remove HTML tags
    const tmp = document.createElement("DIV");
    tmp.innerHTML = text;
    let plain = tmp.textContent || tmp.innerText || "";

    // Trim to 50 chars
    if (plain.length > 50) {
        return plain.substring(0, 50) + "...";
    }
    return plain;
}

function getScore(item) {
    let score = 0;
    const text = item.title + item.summary;
    const keywords = ["宇宙", "動物", "パンダ", "ゲーム", "アニメ", "将棋", "大谷", "選手", "ランキング", "新種", "発見", "ロボット"];
    const negatives = ["死亡", "殺害", "遺体", "容疑者", "死刑"];

    for (const k of keywords) {
        if (text.includes(k)) score += 10;
    }
    for (const n of negatives) {
        if (text.includes(n)) score -= 5;
    }
    return score;
}

function processAndSortNews(articles) {
    // 1. Group by type
    const buckets = { top: [], hard: [], soft: [] };
    const seenLinks = new Set();

    for (const art of articles) {
        if (seenLinks.has(art.link)) continue;

        if (buckets[art.type]) {
            // Limit per source/type mix logic (simplified here)
            buckets[art.type].push(art);
            seenLinks.add(art.link);
        }
    }

    // 2. Sort within buckets
    buckets.top.sort((a, b) => getScore(b) - getScore(a));
    buckets.hard.sort((a, b) => getScore(b) - getScore(a));
    buckets.soft.sort((a, b) => getScore(b) - getScore(a));

    // 3. Mix
    const finalList = [...buckets.top.slice(0, 5)]; // Top 5 major news

    // Mix Hard and Soft
    const softs = buckets.soft;
    const hards = buckets.hard;
    let sIdx = 0, hIdx = 0;

    while (finalList.length < 30) {
        if (sIdx < softs.length) finalList.push(softs[sIdx++]);
        if (sIdx < softs.length) finalList.push(softs[sIdx++]);
        if (hIdx < hards.length) finalList.push(hards[hIdx++]);

        if (sIdx >= softs.length && hIdx >= hards.length) break;
    }

    return finalList;
}

function renderNews(newsItems) {
    const grid = document.getElementById('news-grid');

    if (newsItems.length === 0) {
        grid.innerHTML = '<div class="empty-state">ニュースが見つかりませんでした。</div>';
        return;
    }

    newsItems.forEach((item, index) => {
        const card = document.createElement('div');
        card.className = 'news-card';
        card.style.animationDelay = `${index * 50}ms`;

        let sourceClass = 'source-other';
        if (item.source.includes('Yahoo')) sourceClass = 'source-yahoo';
        if (item.source.includes('NHK')) sourceClass = 'source-nhk';
        if (item.source.includes('朝日')) sourceClass = 'source-asahi';

        // Image Logic
        let imageHtml = '';
        let customImage = null;
        let emoji = '📰';
        let bgStyle = 'linear-gradient(135deg, #bdc3c7, #2c3e50)';

        const cat = item.category || "";
        const title = item.title || "";

        // Determine Custom Image based on Category/Keywords
        if (cat.includes("主要") || title.includes("主要")) {
            customImage = 'static/images/genre_main.png';
        } else if (cat.includes("政治")) {
            customImage = 'static/images/genre_politics.png';
        } else if (cat.includes("経済")) {
            customImage = 'static/images/genre_economy.png';
        } else if (cat.includes("科学") || cat.includes("宇宙") || title.includes("宇宙") || cat.includes("IT") || cat.includes("技術")) {
            customImage = 'static/images/genre_science.png';
        } else if (cat.includes("スポーツ") || title.includes("大谷")) {
            customImage = 'static/images/genre_sports.png';
        } else if (cat.includes("国際")) {
            customImage = 'static/images/genre_international.png';
        } else if (cat.includes("くらし") || cat.includes("ライフ")) {
            customImage = 'static/images/genre_life.png';
        } else if (cat.includes("話題") || cat.includes("エンタメ")) {
            customImage = 'static/images/genre_topics.png';
        }

        if (customImage) {
            imageHtml = `
                <a href="${item.link}" target="_blank" rel="noopener noreferrer" style="display:block">
                    <div class="card-image-wrapper">
                        <img src="${customImage}" class="card-image-content">
                    </div>
                </a>
            `;
        } else {
            // Fallback for unknown categories
            imageHtml = `
                <a href="${item.link}" target="_blank" rel="noopener noreferrer" style="display:block">
                    <div class="card-image-wrapper cate-art" style="background: ${bgStyle};">
                        <span style="font-size: 4rem; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.2));">${emoji}</span>
                    </div>
                </a>
            `;
        }

        // Also check if valid thumbnail from RSS exists and override? 
        // For uniformity, maybe prefer genre images unless it's a really specific article image?
        // Let's stick to genre images for now as they are high quality, 
        // unless the item actually has a good thumbnail. 
        // But rss2json thumbnails are often small. Let's force genre images for consistency 
        // as per user's preference for the "premium" look.

        card.innerHTML = `
            ${imageHtml}
            <div class="card-content">
                <div class="card-header">
                    <span class="badge ${sourceClass}">${item.source}</span>
                    <span class="category">${item.category}</span>
                </div>
                <h2>
                    <a href="${item.link}" target="_blank" rel="noopener noreferrer">
                        <span class="link-icon">↗</span> ${item.title}
                    </a>
                </h2>
                <p class="summary">${item.summary}</p>
            </div>
        `;
        grid.appendChild(card);
    });
}
