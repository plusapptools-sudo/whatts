let currentQuery = '';
let currentStart = 0;
let isLastPage = false;
let totalResults = 0;
let isActive = false;
let targetGroupCount = 0;
const MAX_FREE_RESULTS = 10;
const GUMROAD_PRODUCT_ID = "fNeJOjkzr1xhQJlTuBHIUA==";
const LICENSE_CHECK_INTERVAL = 24 * 60 * 60 * 1000; // 24 hours

// Open the side panel when the extension icon is clicked
chrome.action.onClicked.addListener((tab) => {
    chrome.sidePanel.open({ tabId: tab.id });
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "searchAndScrape") {
        currentQuery = request.query;
        currentStart = 0;
        isLastPage = false;
        totalResults = 0;
        isActive = true;
        targetGroupCount = request.groupCount;

        // Check if in free version and limit to 10 results
        chrome.storage.sync.get(['licenseStatus'], (result) => {
            const isProVersion = result.licenseStatus?.isValid;
            if (!isProVersion) {
                targetGroupCount = Math.min(targetGroupCount, MAX_FREE_RESULTS);
            }
            searchNextPage();
        })
    } else if (request.action === "scrapingResults") {
        if (!isActive) return;
        totalResults += request.results.length;
        chrome.runtime.sendMessage({action: "displayResults", results: request.results});
        
        // Check if this is the last page of search results
        if (request.isLastPage) {
            isLastPage = true;
            console.log("Last page of Google search results detected. Stopping scraping.");
            chrome.runtime.sendMessage({
                action: "scrapingComplete", 
                message: "Reached the last page of search results. Found " + totalResults + " WhatsApp groups."
            });
            resetState();
            return;
        }
        
        if (!isLastPage && totalResults < targetGroupCount) {
            setTimeout(searchNextPage, 1000);
        } else {
            chrome.runtime.sendMessage({action: "scrapingComplete"});
            resetState();
        }
    } else if (request.action === "noMoreResults") {
        isLastPage = true;
        chrome.runtime.sendMessage({
            action: "scrapingComplete",
            message: request.message || "No more WhatsApp groups found."
        });
        resetState();
    } else if (request.action === "stopScraping") {
        resetState();
    } else if (request.action === "verifyLicense") {
        verifyLicense(request.licenseKey).then(result => {
            sendResponse(result);
        });
        return true;
    } else if (request.action === "checkLicenseStatus") {
        chrome.storage.sync.get(['licenseStatus'], function(result) {
            sendResponse(result.licenseStatus || { isValid: false });
        });
        return true;
    } else if (request.action === "diagnostics") {
        // Store the diagnostic information to help improve the extension
        chrome.storage.local.get(['scraperDiagnostics'], function(result) {
            const allDiagnostics = result.scraperDiagnostics || [];
            
            // Add new diagnostic data with timestamp
            allDiagnostics.push({
                timestamp: Date.now(),
                data: request.data
            });
            
            // Keep only the last 50 records to avoid storage bloat
            if (allDiagnostics.length > 50) {
                allDiagnostics.shift();
            }
            
            chrome.storage.local.set({ scraperDiagnostics: allDiagnostics });
            
            // If we're having consistent problems, log it
            const recentDiagnostics = allDiagnostics.slice(-5);
            const failureCount = recentDiagnostics.filter(d => 
                !d.data.foundContainer || !d.data.foundResults
            ).length;
            
            if (failureCount >= 3) {
                console.warn("Scraper is failing consistently. Consider checking for Google page structure changes.");
            }
        });
    } else if (request.action === "reportScraperFailure") {
        // Store detailed info about scraping failures for future improvements
        chrome.storage.local.get(['scraperFailureReports'], function(result) {
            const reports = result.scraperFailureReports || [];
            
            // Add new failure report with timestamp and details
            reports.push({
                timestamp: Date.now(),
                query: currentQuery || "Unknown",
                url: request.url,
                userFeedback: request.feedback,
                browser: navigator.userAgent
            });
            
            // Keep only the last 100 reports to save space
            if (reports.length > 100) {
                reports.shift();
            }
            
            chrome.storage.local.set({ scraperFailureReports: reports });
            
            // Immediately reset the strategies to try different approaches next time
            chrome.storage.local.get(['strategyStats'], function(statsResult) {
                // Reset stats but keep track of which ones were previously successful
                const oldStats = statsResult.strategyStats || {};
                const newStats = {};
                
                // Reset counter values but keep the keys to remember which ones worked before
                for (const category in oldStats) {
                    newStats[category] = {};
                    for (const key in oldStats[category]) {
                        // Set to 0 so they still exist but will be tried again
                        newStats[category][key] = 0;
                    }
                }
                
                chrome.storage.local.set({ strategyStats: newStats });
            });
        });
        
        sendResponse({ status: "success", message: "Thank you for your feedback!" });
        return true;
    }
});

function searchNextPage() {
    if (!isActive) return;
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        let currentTab = tabs[0];
        const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(currentQuery)}&num=100&start=${currentStart}`;
        chrome.tabs.update(currentTab.id, {url: searchUrl});
        currentStart += 100;
    });
}

function resetState() {
    isActive = false;
    currentQuery = '';
    currentStart = 0;
    isLastPage = false;
    totalResults = 0;
    targetGroupCount = 0;
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (isActive && changeInfo.status === 'complete' && tab.url.includes("google.com/search")) {
        chrome.scripting.executeScript({
            target: { tabId: tabId },
            files: ['content.js']
        }, () => {
            chrome.tabs.sendMessage(tabId, {action: "scrape", targetGroupCount: targetGroupCount});
        });
    }
});

// Remove popup-related code and keep only the sidePanel-related connections
chrome.runtime.onConnect.addListener(function(port) {
    if (port.name === "sidePanel") {
        port.onDisconnect.addListener(function() {
            resetState();
        });
    }
});

function verifyLicense(licenseKey) {
    const apiUrl = `https://api.gumroad.com/v2/licenses/verify`;
    
    const formData = new URLSearchParams();
    formData.append('product_id', GUMROAD_PRODUCT_ID);
    formData.append('license_key', licenseKey);
    
    return fetch(apiUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: formData
    })
    .then(response => response.json())
    .then(data => {
        if (data.success) {
            // Format the response data
            const purchaseData = data.purchase;
            
            // Store license info
            chrome.storage.sync.set({
                licenseStatus: {
                    isValid: true,
                    key: licenseKey,
                    email: purchaseData.email,
                    purchaseDate: purchaseData.created_at,
                    expiryDate: calculateExpiryDate(purchaseData),
                    lastChecked: Date.now()
                }
            });
            
            return {
                isValid: true,
                purchaseData: purchaseData
            };
        } else {
            return {
                isValid: false,
                error: data.message || 'Invalid license key'
            };
        }
    })
    .catch(error => {
        console.error('License verification error:', error);
        return {
            isValid: false,
            error: 'Network error during verification'
        };
    });
}

function calculateExpiryDate(purchaseData) {
    // Add your license duration logic here
    // For example, 1 year from purchase date
    const purchaseDate = new Date(purchaseData.created_at);
    return purchaseDate.setFullYear(purchaseDate.getFullYear() + 1);
}

function checkLicenseExpiration() {
    chrome.storage.sync.get(['licenseStatus'], function(result) {
        if (result.licenseStatus?.isValid) {
            const now = Date.now();
            
            // Check if license has expired
            if (now >= result.licenseStatus.expiresAt) {
                // License expired - remove it and notify user
                chrome.storage.sync.remove('licenseStatus', () => {
                    chrome.runtime.sendMessage({
                        action: "licenseExpired",
                        message: "Your license has expired. Please renew to continue using pro features."
                    });
                });
            } else if (now >= result.licenseStatus.verifiedAt + LICENSE_CHECK_INTERVAL) {
                // Re-verify license if check interval has passed
                verifyLicense(result.licenseStatus.key);
            }
        }
    });
}

// Check license status periodically
setInterval(checkLicenseExpiration, 60 * 60 * 1000); // Check every hour

// Check on startup
chrome.runtime.onStartup.addListener(checkLicenseExpiration);

// Handle installation
chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === "install") {
        // Open website in new tab when extension is installed
        chrome.tabs.create({
            url: "https://rovelin.com/Our-products"
        });
    }
});

// Handle uninstallation
chrome.runtime.setUninstallURL(
    "https://docs.google.com/forms/d/e/1FAIpQLSfHl32ssxbpdNPGt3zlkVGj9baP_mXq0Njn0pKX7LgHA8Qe5w/viewform?usp=preview",
    () => {
        if (chrome.runtime.lastError) {
            console.error("Error setting uninstall URL:", chrome.runtime.lastError);
        }
    }
);

// Periodically analyze failure reports to adapt the scraper
function analyzeFailureReports() {
    chrome.storage.local.get(['scraperFailureReports', 'scraperDiagnostics'], function(result) {
        const reports = result.scraperFailureReports || [];
        const diagnostics = result.scraperDiagnostics || [];
        
        if (reports.length > 10) {
            // Check for patterns in failures
            const last24Hours = Date.now() - (24 * 60 * 60 * 1000);
            const recentReports = reports.filter(r => r.timestamp > last24Hours);
            
            // If we have multiple recent reports, try to adapt
            if (recentReports.length >= 3) {
                console.log(`Analyzing ${recentReports.length} recent failure reports to improve scraper`);
                
                // Notification for extension developer (you can modify this to send to your server)
                if (recentReports.length >= 5) {
                    // This creates a notification for developers to check if Google changed something
                    chrome.notifications.create({
                        type: 'basic',
                        iconUrl: 'img/icon128.png',
                        title: 'WhatsApp Group Finder Alert',
                        message: `Multiple users (${recentReports.length}) have reported scraping failures in the last 24 hours. Google may have changed their page structure.`
                    });
                }
            }
        }
    });
}

// Run failure analysis daily
setInterval(analyzeFailureReports, 24 * 60 * 60 * 1000);

// Also check on startup
chrome.runtime.onStartup.addListener(function() {
    // Wait a bit to make sure everything is loaded
    setTimeout(analyzeFailureReports, 5000);
});