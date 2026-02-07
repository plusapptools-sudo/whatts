/**
 * WhatsApp Group Finder - Content Script
 * Robust scraper that adapts to Google's changing structure
 */

// Configuration object with multiple extraction strategies
const extractionConfig = {
  // Multiple strategies to detect search results containers
  resultContainers: [
    // Strategy 1: Traditional Google result containers
    { selector: '#search', type: 'css' },
    { selector: '#rso', type: 'css' },
    { selector: '#center_col', type: 'css' },
    { selector: 'div[data-sokoban-container]', type: 'css' },
    // Strategy 2: XPath for result blocks
    { selector: '//div[.//h3 and .//cite and .//a[@href]]', type: 'xpath' },
    // Strategy 3: Heuristic - large div with many links
    { 
      type: 'heuristic',
      finder: () => {
        const divs = Array.from(document.querySelectorAll('div'));
        return divs
          .filter(div => div.querySelectorAll('a[href^="http"]:not([href*="google"])').length > 3)
          .sort((a, b) => b.querySelectorAll('a').length - a.querySelectorAll('a').length)[0];
      }
    }
  ],
  
  // Multiple strategies to extract search result items
  resultItems: [
    // Strategy 1: Traditional class-based selector
    { selector: '.g', type: 'css' },
    // Strategy 2: Structure-based selector
    { selector: 'div:has(h3):has(a)', type: 'css' },
    // Strategy 3: XPath by structure
    { selector: '//div[.//h3 and .//a[@href]]', type: 'xpath' },
    // Strategy 4: Heuristic - find blocks with titles and links
    {
      type: 'heuristic',
      finder: (container) => {
        // Look for elements that have headings and links
        const potentialResults = [];
        const headings = container.querySelectorAll('h3');
        
        headings.forEach(heading => {
          let parent = heading.parentElement;
          // Walk up to find a container with both the heading and a link
          for (let i = 0; i < 4 && parent; i++) {
            if (parent.querySelector('a[href^="http"]:not([href*="google"])')) {
              potentialResults.push(parent);
              break;
            }
            parent = parent.parentElement;
          }
        });
        
        return potentialResults;
      }
    }
  ],
  
  // Multiple strategies to extract titles
  titleExtractors: [
    // Strategy 1: Find h3 inside result
    { selector: 'h3', type: 'css' },
    // Strategy 2: Find any large heading text
    {
      type: 'heuristic',
      finder: (resultItem) => {
        // Find the largest text node
        const textNodes = [];
        const walker = document.createTreeWalker(resultItem, NodeFilter.SHOW_TEXT, null, false);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (node.textContent.trim().length > 10) {
            textNodes.push({
              node,
              length: node.textContent.trim().length,
              fontSize: parseInt(window.getComputedStyle(node.parentElement).fontSize) || 0
            });
          }
        }
        textNodes.sort((a, b) => b.fontSize - a.fontSize || b.length - a.length);
        return textNodes.length > 0 ? textNodes[0].node.parentElement : null;
      }
    }
  ],
  
  // Multiple strategies to extract snippet text
  snippetExtractors: [
    // Strategy 1: Traditional class-based selectors
    { selector: '.VwiC3b, .st', type: 'css' },
    // Strategy 2: Structure-based selector
    { selector: 'div:not(:has(h3)):not(:has(a))', type: 'css' },
    // Strategy 3: Find text after title
    {
      type: 'heuristic',
      finder: (resultItem, titleElement) => {
        if (!titleElement) return null;
        
        // Get all text nodes after the title element
        const textNodes = [];
        let foundTitle = false;
        const walker = document.createTreeWalker(resultItem, NodeFilter.SHOW_TEXT, null, false);
        
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (!foundTitle) {
            // Check if we've reached the title node
            if (titleElement.contains(node)) {
              foundTitle = true;
            }
            continue;
          }
          
          // Collect text nodes after the title
          if (node.textContent.trim().length > 5) {
            textNodes.push(node);
          }
        }
        
        if (textNodes.length > 0) {
          // Combine all found text nodes
          return { 
            textContent: textNodes.map(node => node.textContent.trim()).join(' ')
          };
        }
        
        return null;
      }
    }
  ]
};

// Track which strategies are working
let strategyStats = {
  resultContainers: {},
  resultItems: {},
  titleExtractors: {},
  snippetExtractors: {}
};

// Load saved strategy stats and reorder strategies
function loadStrategyStats() {
  chrome.storage.local.get(['strategyStats'], function(result) {
    if (result.strategyStats) {
      strategyStats = result.strategyStats;
      
      // Reorder strategies based on success rates
      for (const category in strategyStats) {
        if (extractionConfig[category]) {
          const stats = strategyStats[category];
          const orderedIndices = Object.keys(stats)
            .map(key => parseInt(key))
            .sort((a, b) => (stats[b] || 0) - (stats[a] || 0));
          
          if (orderedIndices.length > 0) {
            // Create a new array with strategies in order of success
            const newOrderedStrategies = orderedIndices
              .map(index => extractionConfig[category][index])
              .filter(Boolean);
            
            // Add any strategies that don't have stats yet
            const remainingStrategies = extractionConfig[category]
              .filter((_, i) => !orderedIndices.includes(i));
            
            // Update the extraction config with the reordered strategies
            extractionConfig[category] = [...newOrderedStrategies, ...remainingStrategies];
          }
        }
      }
    }
  });
}

// Update strategy stats when we successfully find elements
function updateStrategyStats(category, index, count = 1) {
  if (!strategyStats[category]) {
    strategyStats[category] = {};
  }
  
  strategyStats[category][index] = (strategyStats[category][index] || 0) + count;
  
  // Save updated stats
  chrome.storage.local.set({ strategyStats });
}

// Replace the findElements function with this improved version that tracks stats
function findElements(strategies, context, previousResult = null) {
  const category = strategies === extractionConfig.resultContainers ? 'resultContainers' :
                   strategies === extractionConfig.resultItems ? 'resultItems' :
                   strategies === extractionConfig.titleExtractors ? 'titleExtractors' :
                   strategies === extractionConfig.snippetExtractors ? 'snippetExtractors' : null;
  
  for (let i = 0; i < strategies.length; i++) {
    const strategy = strategies[i];
    try {
      if (strategy.type === 'css') {
        const elements = context.querySelectorAll(strategy.selector);
        if (elements && elements.length > 0) {
          // Record successful strategy
          if (category) updateStrategyStats(category, i, elements.length);
          return Array.from(elements);
        }
      } 
      else if (strategy.type === 'xpath') {
        const result = document.evaluate(
          strategy.selector,
          context,
          null,
          XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
          null
        );
        
        if (result.snapshotLength > 0) {
          const elements = [];
          for (let j = 0; j < result.snapshotLength; j++) {
            elements.push(result.snapshotItem(j));
          }
          // Record successful strategy
          if (category) updateStrategyStats(category, i, elements.length);
          return elements;
        }
      }
      else if (strategy.type === 'heuristic') {
        const result = strategy.finder(context, previousResult);
        if (result) {
          const elements = Array.isArray(result) ? result : [result];
          // Record successful strategy
          if (category && elements.length > 0) updateStrategyStats(category, i, elements.length);
          return elements;
        }
      }
    } catch (error) {
      console.warn(`Strategy failed:`, error);
      // Continue to next strategy
    }
  }
  
  return [];
}

/**
 * Check if a URL is a valid and complete WhatsApp group link
 * @param {string} url - The URL to check
 * @returns {boolean} - True if valid and complete WhatsApp link, false otherwise
 */
function isValidWhatsAppLink(url) {
  if (!url) return false;
  
  // Normalize the URL to lowercase for easier checking
  const lowerUrl = url.toLowerCase();
  
  // Direct WhatsApp group invite links must have the proper format
  if (lowerUrl.includes('chat.whatsapp.com/')) {
    // Extract the invite code and check its format
    const chatLinkRegex = /chat\.whatsapp\.com\/([a-zA-Z0-9_-]{10,})/i;
    const match = url.match(chatLinkRegex);
    
    // If we found a match and the invite code is at least 10 characters long
    if (match && match[1] && match[1].length >= 10) {
      return true;
    }
    return false; // Invalid or incomplete chat.whatsapp.com link
  }
  
  // WhatsApp "wa.me" direct links must have a valid phone number
  if (lowerUrl.includes('wa.me/')) {
    const waLinkRegex = /wa\.me\/(\d{10,})/i;
    const match = url.match(waLinkRegex);
    
    // If we found a match and the phone number is at least 10 digits
    if (match && match[1] && match[1].length >= 10) {
      return true;
    }
    return false; // Invalid or incomplete wa.me link
  }
  
  // WhatsApp API links must have proper parameters
  if (lowerUrl.includes('api.whatsapp.com/send')) {
    const apiLinkRegex = /api\.whatsapp\.com\/send\?([^"'\s]*phone=\d{10,}[^"'\s]*)/i;
    const match = url.match(apiLinkRegex);
    
    // Must have a phone parameter with at least 10 digits
    if (match && match[1]) {
      return true;
    }
    return false; // Invalid or incomplete API link
  }
  
  // WhatsApp web links
  if (lowerUrl.includes('web.whatsapp.com/')) {
    // These are generally not group invite links, but we'll be lenient
    // and accept them if they have enough structure
    if (url.length > 30) { // Arbitrary check for a reasonably complete URL
      return true;
    }
    return false;
  }
  
  // Specifically exclude Facebook and common non-WhatsApp social media sites
  const excludedSites = ['facebook.com', 'fb.com', 'instagram.com', 'twitter.com', 
                         'linkedin.com', 'youtube.com', 'reddit.com', 'pinterest.com'];
  
  for (const site of excludedSites) {
    if (lowerUrl.includes(site)) {
      return false;
    }
  }
  
  // If it has WhatsApp in the domain but doesn't match known patterns, be conservative and reject
  if (lowerUrl.includes('whatsapp')) {
    return false;
  }
  
  return false; // By default, reject URLs that don't match our criteria
}

/**
 * Extract WhatsApp group invite links from text using multiple patterns
 * Only returns complete and valid links
 */
function extractWhatsAppLink(text) {
  if (!text) return '';
  
  // Multiple regex patterns for different WhatsApp link formats
  const patterns = [
    // Standard group invite links with invite code
    /https?:\/\/chat\.whatsapp\.com\/[a-zA-Z0-9_-]{10,}/gi,
    // Links with @ prefix (like @https://chat.whatsapp.com/...)
    /@?https?:\/\/chat\.whatsapp\.com\/[a-zA-Z0-9_-]{10,}/gi,
    // wa.me links with phone number
    /https?:\/\/wa\.me\/[0-9]{10,}/gi,
    // api.whatsapp.com links with phone parameter
    /https?:\/\/api\.whatsapp\.com\/send\?[^"'\s]*phone=[0-9]{10,}[^"'\s]*/gi,
    // Partial matches that we can complete
    /chat\.whatsapp\.com\/[a-zA-Z0-9_-]{10,}/gi,
    /wa\.me\/[0-9]{10,}/gi
  ];
  
  // Try each pattern
  for (const pattern of patterns) {
    const matches = text.match(pattern);
    if (matches && matches.length > 0) {
      let url = matches[0];
      
      // Remove @ prefix if present
      if (url.startsWith('@')) {
        url = url.substring(1);
      }
      
      // Clean up the URL - remove trailing punctuation or quotes
      url = url.replace(/[^a-zA-Z0-9\/:\.=?&%_-]$/, '');
      
      // Fix URL encoding if needed
      if (url.includes('%3A%2F%2F')) {
        try {
          url = decodeURIComponent(url);
        } catch (e) {
          // If decoding fails, keep the original URL
        }
      }
      
      // Ensure URL starts with http if it's a partial match
      if (!url.startsWith('http')) {
        url = `https://${url}`;
      }
      
      // Final validation check to make sure it's complete
      if (isValidWhatsAppLink(url)) {
        return url;
      }
    }
  }
  
  return '';
}

/**
 * Last resort method - directly extract any WhatsApp links from the entire page content
 * This will work even when all other selector strategies fail
 */
function extractWhatsAppLinksDirectly() {
  // Get the entire page text
  const pageText = document.body.innerText;
  const results = [];
  
  // Track links we've already found within this function
  const localSeenLinks = new Set();
  
  // More comprehensive patterns for WhatsApp URLs
  const patterns = [
    // Standard group invite links
    /https?:\/\/chat\.whatsapp\.com\/[a-zA-Z0-9_-]{10,}/gi,
    // wa.me links
    /https?:\/\/wa\.me\/[0-9]{10,}/gi,
    // api.whatsapp.com links
    /https?:\/\/api\.whatsapp\.com\/send\?[^"'\s]*/gi,
    // web.whatsapp.com links
    /https?:\/\/web\.whatsapp\.com\/[^"'\s]*/gi,
    // URL encoded WhatsApp links
    /https?:\/\/[^"'\s]*chat\.whatsapp\.com[^"'\s]*/gi,
    /https?:\/\/[^"'\s]*wa\.me[^"'\s]*/gi,
    // Partial matches that we can fix
    /chat\.whatsapp\.com\/[a-zA-Z0-9_-]{10,}/gi,
    /wa\.me\/[0-9]{10,}/gi,
    // Handle extremely encoded URLs with % encoding
    /https?:\/\/[^"'\s]*(%3A%2F%2F|\:\/\/)[^"'\s]*(whatsapp|wa\.me)[^"'\s]*/gi
  ];
  
  // Extract all matches from the page
  for (const pattern of patterns) {
    const matches = pageText.match(pattern) || [];
    
    for (let match of matches) {
      // Clean up the URL
      if (!match.startsWith('http')) {
        match = `https://${match}`;
      }
      
      // Validate this is a proper WhatsApp link
      if (!isValidWhatsAppLink(match)) {
        continue;
      }
      
      // Normalize the link to avoid duplicates
      const normalizedLink = normalizeWhatsAppLink(match);
      
      // Skip if we've already seen this link
      if (localSeenLinks.has(normalizedLink)) {
        continue;
      }
      
      localSeenLinks.add(normalizedLink);
      
      // Try to find a relevant title near the link
      let title = findTitleForLink(match);
      
      results.push({
        name: title || "WhatsApp Group",
        link: match
      });
    }
  }
  
  return results;
}

/**
 * Try to find a relevant title for a WhatsApp link
 */
function findTitleForLink(link) {
  // Look for text elements near where this link appears in the page
  const linkText = link.toLowerCase();
  const textNodes = [];
  
  // Create a tree walker to find text nodes
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
  
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const text = node.textContent.trim();
    
    // Only consider non-empty text
    if (text.length > 5) {
      // Check if this text contains the link
      if (node.textContent.toLowerCase().includes(linkText)) {
        // Found direct match - now look for a potential title nearby
        let parent = node.parentElement;
        let siblings = [];
        
        // Walk up 3 levels to find potential title elements
        for (let i = 0; i < 3 && parent; i++) {
          // Look for heading elements
          const headings = parent.querySelectorAll('h1, h2, h3, h4, h5');
          if (headings.length > 0) {
            return headings[0].textContent.trim();
          }
          
          // Look for strong or bold text
          const bold = parent.querySelectorAll('strong, b');
          if (bold.length > 0) {
            return bold[0].textContent.trim();
          }
          
          // Get all text before the link
          if (i === 0) { // Only at the direct parent level
            const childNodes = Array.from(parent.childNodes);
            const linkNodeIndex = childNodes.findIndex(n => n === node);
            
            if (linkNodeIndex > 0) {
              // Get text from previous siblings
              for (let j = 0; j < linkNodeIndex; j++) {
                if (childNodes[j].nodeType === Node.TEXT_NODE) {
                  const siblingText = childNodes[j].textContent.trim();
                  if (siblingText.length > 10) {
                    return siblingText;
                  }
                }
              }
            }
          }
          
          parent = parent.parentElement;
        }
        
        // If we found the link but no title, use a segment of text before the link
        const fullText = node.textContent.trim();
        const linkIndex = fullText.toLowerCase().indexOf(linkText);
        
        if (linkIndex > 10) {
          // Use up to 50 chars before the link as the title
          const start = Math.max(0, linkIndex - 50);
          return fullText.substring(start, linkIndex).trim();
        }
      }
    }
  }
  
  return null;
}

/**
 * Extract WhatsApp URLs from Google search result links
 * Google often encodes the destination URL in parameters like 'url' or 'q'
 */
function extractWhatsAppFromGoogleURLs() {
  const results = [];
  const googleLinks = document.querySelectorAll('a[href^="https://www.google.com/url"]');
  // Track links we've already found within this function
  const localSeenLinks = new Set();
  
  googleLinks.forEach(link => {
    try {
      // Parse the URL to extract parameters
      const url = new URL(link.href);
      const params = new URLSearchParams(url.search);
      
      // Google usually puts the destination URL in the 'url' or 'q' parameter
      const destination = params.get('url') || params.get('q');
      
      if (destination) {
        // Check if this destination contains a WhatsApp link
        const lowerDest = destination.toLowerCase();
        if (lowerDest.includes('whatsapp') || lowerDest.includes('wa.me')) {
          // Extract the actual WhatsApp URL
          let whatsappLink = extractWhatsAppLink(destination);
          
          if (whatsappLink && isValidWhatsAppLink(whatsappLink)) {
            // Normalize the link to avoid duplicates
            const normalizedLink = normalizeWhatsAppLink(whatsappLink);
            
            // Skip if we've already seen this link
            if (localSeenLinks.has(normalizedLink)) {
              return;
            }
            
            localSeenLinks.add(normalizedLink);
            
            // Try to get a title from the link text or parent elements
            const linkText = link.textContent.trim();
            let title = linkText;
            
            // If link text is very short, look for a better title
            if (linkText.length < 10 || linkText.toLowerCase().includes('whatsapp')) {
              // Look for nearby headings or descriptive text
              const parent = link.closest('div');
              if (parent) {
                const heading = parent.querySelector('h3');
                if (heading) {
                  title = heading.textContent.trim();
                }
              }
            }
            
            results.push({
              name: title || "WhatsApp Group",
              link: whatsappLink
            });
          }
        }
      }
    } catch (e) {
      // Skip this link if there's an error parsing it
      console.warn("Error parsing Google URL:", e);
    }
  });
  
  return results;
}

/**
 * Check if this is the last page of Google search results
 * @returns {boolean} True if this appears to be the last page of results
 */
function isLastSearchResultsPage() {
  // Method 1: Look for specific messages that indicate no more results
  const noMoreResultsIndicators = [
    "did not match any documents",
    "did not return any results",
    "No results found for",
    "No more results",
    "Try different keywords",
    "End of results",
    "That's all we have"
  ];
  
  const pageText = document.body.innerText;
  for (const indicator of noMoreResultsIndicators) {
    if (pageText.includes(indicator)) {
      console.log("Last page detected: Found indicator text: " + indicator);
      return true;
    }
  }
  
  // Method 2: Check for absence of a "Next" button or link
  const nextButtons = document.querySelectorAll('a#pnnext, a.pn[href*="start="], a[aria-label="Next page"], a[href][data-ved]:has(svg)');
  if (nextButtons.length === 0) {
    console.log("Last page detected: No 'Next' button found");
    return true;
  }
  
  // Method 3: Check for the presence of specific UI elements indicating end of results
  const navFooter = document.querySelector('#foot, #footcnt, #botstuff');
  if (navFooter) {
    // Look for navigation that doesn't have a next button
    const navElements = navFooter.querySelectorAll('table, div[role="navigation"]');
    for (const nav of navElements) {
      // If navigation exists but has no "Next" link, it's likely the last page
      if (nav && nav.textContent.includes("Previous") && !nav.textContent.includes("Next")) {
        console.log("Last page detected: Navigation shows Previous but no Next");
        return true;
      }
    }
  }
  
  // Method 4: Check if we're at a high page number
  const url = window.location.href;
  const startMatch = url.match(/[&?]start=(\d+)/);
  if (startMatch && parseInt(startMatch[1]) > 900) {
    // Google rarely shows more than 1000 results (typically 10 pages with 100 results each)
    console.log("Last page detected: High page number (over 900)");
    return true;
  }
  
  // Method 5: Check for "repeat" results
  // If Google is showing the same results again, it's likely run out of unique results
  if (document.querySelector('.AaVjTc a.fl.YyVfkd')) {
    console.log("Last page detected: 'Repeat results' UI element found");
    return true;
  }
  
  return false;
}

/**
 * Main function to scrape Google search results
 */
function scrapeGoogleSearchResults(targetGroupCount) {
  // Load strategy statistics to use the most successful strategies first
  loadStrategyStats();
  
  const results = [];
  let foundRelevantData = false;
  
  // Check if this is the last page of search results
  const lastPage = isLastSearchResultsPage();
  
  // Used to track seen links to avoid duplicates
  const seenLinks = new Set();
  
  // Helper function to add results without duplicates
  function addUniqueResults(newResults) {
    for (const result of newResults) {
      // First, verify this is a valid WhatsApp link
      if (!isValidWhatsAppLink(result.link)) {
        console.log(`Skipping non-WhatsApp URL: ${result.link}`);
        continue;
      }
      
      // Normalize the URL to ensure consistent comparison
      const normalizedLink = normalizeWhatsAppLink(result.link);
      
      // Only add if we haven't seen this link before
      if (!seenLinks.has(normalizedLink)) {
        seenLinks.add(normalizedLink);
        results.push(result);
        
        // Stop if we've reached the target count
        if (results.length >= targetGroupCount) {
          break;
        }
      }
    }
  }
  
  // First try: Extract from Google's redirect URLs (very reliable)
  const googleUrlResults = extractWhatsAppFromGoogleURLs();
  if (googleUrlResults.length > 0) {
    addUniqueResults(googleUrlResults);
    foundRelevantData = true;
    
    // If we already have enough results, return them
    if (results.length >= targetGroupCount) {
      return results;
    }
  }
  
  // Second try: Use our selector-based strategies
  // Step 1: Find the container with search results
  const containers = findElements(extractionConfig.resultContainers, document);
  if (containers.length === 0) {
    console.warn("Could not find search results container");
    
    // LAST RESORT: Direct extraction when containers can't be found
    console.log("Attempting direct content extraction as last resort");
    const directResults = extractWhatsAppLinksDirectly();
    addUniqueResults(directResults);
    
    return results;
  }
  
  const container = containers[0]; // Use the first container found
  
  // Step 2: Find all search result items
  const resultItems = findElements(extractionConfig.resultItems, container);
  
  if (resultItems.length > 0) {
    foundRelevantData = true;
    
    // Process each result item
    for (const resultItem of resultItems) {
      // Extract title
      const titleElements = findElements(extractionConfig.titleExtractors, resultItem);
      const titleElement = titleElements.length > 0 ? titleElements[0] : null;
      const title = titleElement ? titleElement.textContent.trim() : "Untitled Group";
      
      // Extract snippet
      const snippetElements = findElements(extractionConfig.snippetExtractors, resultItem, titleElement);
      
      // Look for WhatsApp links in various places
      let link = '';
      
      // Check in snippet text
      if (snippetElements.length > 0) {
        const snippetText = snippetElements[0].textContent;
        link = extractWhatsAppLink(snippetText);
      }
      
      // If no link found in snippet, check the entire result item
      if (!link) {
        link = extractWhatsAppLink(resultItem.textContent);
      }
      
      // Check if there are any URLs in the result that contain WhatsApp
      if (!link) {
        const anchors = resultItem.querySelectorAll('a[href]');
        for (const anchor of anchors) {
          const href = anchor.getAttribute('href');
          if (href && (href.includes('whatsapp') || href.includes('wa.me'))) {
            link = href;
            break;
          }
        }
      }
      
      if (link) {
        // Ensure link starts with http
        if (!link.startsWith('http')) {
          link = `https://${link}`;
        }
        
        // Verify this is a valid WhatsApp link before adding
        if (!isValidWhatsAppLink(link)) {
          console.log(`Skipping non-WhatsApp URL: ${link}`);
          continue;
        }
        
        // Check if we already have this link
        const normalizedLink = normalizeWhatsAppLink(link);
        if (!seenLinks.has(normalizedLink)) {
          seenLinks.add(normalizedLink);
          results.push({ name: title, link });
        }
      }
      
      // Stop if we've reached the target count
      if (results.length >= targetGroupCount) {
        break;
      }
    }
  }
  
  // LAST RESORT: If we didn't find any WhatsApp links using selectors, try direct extraction
  if (results.length === 0) {
    console.log("No WhatsApp links found with selectors, trying direct extraction");
    const directResults = extractWhatsAppLinksDirectly();
    addUniqueResults(directResults);
    
    if (directResults.length > 0) {
      foundRelevantData = true;
    }
  }
  
  // If no relevant results were found
  if (!foundRelevantData) {
    const isLastPage = isLastSearchResultsPage();
    chrome.runtime.sendMessage({
      action: "noMoreResults",
      isLastPage: isLastPage,
      message: isLastPage 
        ? "Reached the last page of Google search results." 
        : "No WhatsApp groups found on this page."
    });
  }
  
  // Log statistics for debugging
  console.log(`Found ${results.length} unique WhatsApp group links out of ${resultItems?.length || 0} search results`);
  
  return results;
}

/**
 * Normalize WhatsApp links to avoid duplicates with different formats
 */
function normalizeWhatsAppLink(link) {
  if (!link) return '';
  
  // Convert to lowercase
  let normalized = link.toLowerCase();
  
  // Remove http/https protocol
  normalized = normalized.replace(/^https?:\/\//, '');
  
  // Remove trailing slash
  normalized = normalized.replace(/\/$/, '');
  
  // Remove URL parameters after chat.whatsapp.com links (keeping only the invite code)
  if (normalized.includes('chat.whatsapp.com/')) {
    const parts = normalized.split('chat.whatsapp.com/');
    if (parts.length > 1) {
      const inviteCode = parts[1].split(/[?&#]/)[0]; // Take everything before ?, &, or #
      normalized = 'chat.whatsapp.com/' + inviteCode;
    }
  }
  
  // Remove URL parameters after wa.me links (keeping only the number)
  if (normalized.includes('wa.me/')) {
    const parts = normalized.split('wa.me/');
    if (parts.length > 1) {
      const phoneNumber = parts[1].split(/[?&#]/)[0]; // Take everything before ?, &, or #
      normalized = 'wa.me/' + phoneNumber;
    }
  }
  
  return normalized;
}

/**
 * Extract text from a DOM element considering hidden elements
 */
function extractVisibleText(element) {
  if (!element) return '';
  
  // Clone the element to avoid modifying the original
  const clone = element.cloneNode(true);
  
  // Remove hidden elements
  const hiddenElements = clone.querySelectorAll('[style*="display:none"], [style*="display: none"], [hidden]');
  hiddenElements.forEach(el => el.remove());
  
  return clone.textContent.trim();
}

// Listen for messages from the background script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "scrape") {
    const results = scrapeGoogleSearchResults(request.targetGroupCount);
    const isLastPage = isLastSearchResultsPage();
    
    chrome.runtime.sendMessage({
      action: "scrapingResults", 
      results: results,
      isLastPage: isLastPage
    });
  }
});

// Notify that the content script has loaded
chrome.runtime.sendMessage({action: "contentScriptLoaded"});

// Add self-diagnosis capability
function selfDiagnose() {
  const diagnostics = {
    foundContainer: false,
    foundResults: false,
    foundLinks: false,
    strategies: {
      container: null,
      resultItems: null,
      title: null,
      snippet: null
    }
  };
  
  // Test each container strategy
  for (let i = 0; i < extractionConfig.resultContainers.length; i++) {
    try {
      const elements = findElements([extractionConfig.resultContainers[i]], document);
      if (elements.length > 0) {
        diagnostics.foundContainer = true;
        diagnostics.strategies.container = i;
        break;
      }
    } catch (e) {
      // Continue to next strategy
    }
  }
  
  // If we found a container, test result items strategies
  if (diagnostics.foundContainer) {
    const container = findElements([extractionConfig.resultContainers[diagnostics.strategies.container]], document)[0];
    
    for (let i = 0; i < extractionConfig.resultItems.length; i++) {
      try {
        const elements = findElements([extractionConfig.resultItems[i]], container);
        if (elements.length > 0) {
          diagnostics.foundResults = true;
          diagnostics.strategies.resultItems = i;
          
          // Test for WhatsApp links in the results
          for (const element of elements) {
            if (extractWhatsAppLink(element.textContent)) {
              diagnostics.foundLinks = true;
              break;
            }
          }
          break;
        }
      } catch (e) {
        // Continue to next strategy
      }
    }
  }
  
  // Send diagnostic information to background script
  chrome.runtime.sendMessage({
    action: "diagnostics",
    data: diagnostics
  });
}

// Run self-diagnosis after scraping
setTimeout(selfDiagnose, 2000);

// Periodically check if Google has changed their page structure
function checkForGoogleUpdates() {
  // Check if we have enough data to make a decision
  chrome.storage.local.get(['scraperDiagnostics'], function(result) {
    const allDiagnostics = result.scraperDiagnostics || [];
    
    if (allDiagnostics.length < 5) return; // Not enough data
    
    // Get the most recent 5 diagnoses
    const recentDiagnostics = allDiagnostics.slice(-5);
    
    // If we've been consistently failing with our top strategies
    const failureCount = recentDiagnostics.filter(d => 
      !d.data.foundContainer || !d.data.foundResults
    ).length;
    
    if (failureCount >= 3) {
      // Reset strategy statistics to force trying all strategies again
      strategyStats = {
        resultContainers: {},
        resultItems: {},
        titleExtractors: {},
        snippetExtractors: {}
      };
      
      chrome.storage.local.set({ strategyStats });
      console.log("Reset strategy statistics due to consistent failures");
      
      // Try immediately with reset strategies
      loadStrategyStats();
    }
  });
}

// Run the Google update check when the page is loaded
setTimeout(checkForGoogleUpdates, 2500);