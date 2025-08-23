const fs = require('fs').promises;
const path = require('path');
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
const crypto = require('crypto');

class DocumentProcessor {
  constructor() {
    this.supportedFormats = ['.pdf', '.txt', '.docx', '.md'];
    this.storageDir = path.join(__dirname, '../storage');
  }

  async processDocument(filePath, originalName) {
    try {
      const fileExtension = path.extname(originalName).toLowerCase();
      const fileId = this.generateFileId(originalName);
      const fileStats = await fs.stat(filePath);
      
      console.log(`Processing document: ${originalName} (${fileExtension})`);

      let extractedContent;
      let metadata = {
        fileId,
        originalName,
        filePath,
        fileSize: fileStats.size,
        uploadedAt: new Date().toISOString(),
        fileType: fileExtension,
        processingStatus: 'processing'
      };

      // ファイル形式に応じて処理
      switch (fileExtension) {
        case '.pdf':
          extractedContent = await this.processPDF(filePath);
          break;
        case '.docx':
          extractedContent = await this.processDocx(filePath);
          break;
        case '.txt':
        case '.md':
          extractedContent = await this.processText(filePath);
          break;
        default:
          throw new Error(`Unsupported file format: ${fileExtension}`);
      }

      // 内容の基本情報を抽出
      const contentAnalysis = this.analyzeContent(extractedContent);
      
      // メタデータを更新
      metadata = {
        ...metadata,
        ...contentAnalysis,
        processingStatus: 'completed',
        processedAt: new Date().toISOString()
      };

      // 処理済みデータを保存
      await this.saveProcessedDocument(fileId, {
        metadata,
        content: extractedContent
      });

      return {
        success: true,
        fileId,
        metadata,
        contentPreview: extractedContent.slice(0, 500) + '...',
        wordCount: contentAnalysis.wordCount,
        summary: contentAnalysis.summary
      };

    } catch (error) {
      console.error('Document processing error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async processPDF(filePath) {
    const dataBuffer = await fs.readFile(filePath);
    const data = await pdfParse(dataBuffer);
    return data.text;
  }

  async processDocx(filePath) {
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value;
  }

  async processText(filePath) {
    return await fs.readFile(filePath, 'utf-8');
  }

  analyzeContent(content) {
    const words = content.split(/\s+/).filter(word => word.length > 0);
    const wordCount = words.length;
    
    // 簡単な要約（最初の3文）
    const sentences = content.split(/[.!?]+/).filter(s => s.trim().length > 10);
    const summary = sentences.slice(0, 3).join('. ') + '.';
    
    // キーワード抽出（簡易版：頻出単語）
    const keywordMap = {};
    words.forEach(word => {
      const cleanWord = word.toLowerCase().replace(/[^\w]/g, '');
      if (cleanWord.length > 3 && !this.isStopWord(cleanWord)) {
        keywordMap[cleanWord] = (keywordMap[cleanWord] || 0) + 1;
      }
    });
    
    const keywords = Object.entries(keywordMap)
      .sort(([,a], [,b]) => b - a)
      .slice(0, 10)
      .map(([word]) => word);

    // 内容の種類を推定
    const contentType = this.classifyContent(content);
    
    return {
      wordCount,
      summary: summary.length > 300 ? summary.slice(0, 300) + '...' : summary,
      keywords,
      contentType,
      language: this.detectLanguage(content),
      readingTime: Math.ceil(wordCount / 200) // 200語/分で計算
    };
  }

  classifyContent(content) {
    const lowerContent = content.toLowerCase();
    
    if (lowerContent.includes('meeting') || lowerContent.includes('会議') || 
        lowerContent.includes('議事録') || lowerContent.includes('minutes')) {
      return 'meeting_notes';
    } else if (lowerContent.includes('research') || lowerContent.includes('study') || 
               lowerContent.includes('論文') || lowerContent.includes('研究')) {
      return 'research';
    } else if (lowerContent.includes('project') || lowerContent.includes('プロジェクト') || 
               lowerContent.includes('plan') || lowerContent.includes('計画')) {
      return 'project_document';
    } else if (lowerContent.includes('tutorial') || lowerContent.includes('how to') || 
               lowerContent.includes('チュートリアル') || lowerContent.includes('手順')) {
      return 'tutorial';
    } else if (lowerContent.includes('report') || lowerContent.includes('レポート') || 
               lowerContent.includes('analysis') || lowerContent.includes('分析')) {
      return 'report';
    } else {
      return 'general_document';
    }
  }

  detectLanguage(content) {
    // 簡易言語判定
    const japaneseChars = (content.match(/[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF]/g) || []).length;
    const totalChars = content.length;
    
    return japaneseChars / totalChars > 0.1 ? 'ja' : 'en';
  }

  isStopWord(word) {
    const stopWords = [
      'the', 'be', 'to', 'of', 'and', 'that', 'have', 'it', 'not', 'on', 'with', 'he',
      'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we', 'say',
      'her', 'she', 'or', 'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their',
      'です', 'である', 'という', 'として', 'について', 'により', 'によって', 'から', 'まで'
    ];
    return stopWords.includes(word);
  }

  generateFileId(filename) {
    return crypto.createHash('md5')
      .update(filename + Date.now().toString())
      .digest('hex');
  }

  async saveProcessedDocument(fileId, data) {
    const processedDir = path.join(this.storageDir, 'processed');
    await fs.mkdir(processedDir, { recursive: true });
    
    const filePath = path.join(processedDir, `${fileId}.json`);
    await fs.writeFile(filePath, JSON.stringify(data, null, 2));
    
    console.log(`Processed document saved: ${filePath}`);
  }

  async getProcessedDocument(fileId) {
    try {
      const filePath = path.join(this.storageDir, 'processed', `${fileId}.json`);
      const data = await fs.readFile(filePath, 'utf-8');
      return JSON.parse(data);
    } catch (error) {
      return null;
    }
  }

  async listProcessedDocuments() {
    try {
      const processedDir = path.join(this.storageDir, 'processed');
      const files = await fs.readdir(processedDir);
      
      const documents = [];
      for (const file of files) {
        if (file.endsWith('.json')) {
          const fileId = path.basename(file, '.json');
          const doc = await this.getProcessedDocument(fileId);
          if (doc && doc.metadata) {
            documents.push({
              fileId,
              ...doc.metadata,
              contentPreview: doc.content ? doc.content.slice(0, 200) + '...' : ''
            });
          }
        }
      }
      
      return documents.sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
    } catch (error) {
      console.error('Error listing documents:', error);
      return [];
    }
  }

  async searchInDocuments(query) {
    try {
      const documents = await this.listProcessedDocuments();
      const results = [];

      for (const doc of documents) {
        const fullDoc = await this.getProcessedDocument(doc.fileId);
        if (fullDoc && fullDoc.content) {
          const relevanceScore = this.calculateRelevance(query, fullDoc.content, fullDoc.metadata);
          if (relevanceScore > 0) {
            results.push({
              ...doc,
              relevanceScore,
              matchedSnippets: this.extractSnippets(query, fullDoc.content)
            });
          }
        }
      }

      return results
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, 10);
    } catch (error) {
      console.error('Search error:', error);
      return [];
    }
  }

  calculateRelevance(query, content, metadata) {
    const queryLower = query.toLowerCase();
    const contentLower = content.toLowerCase();
    const metadataText = (metadata.keywords || []).join(' ').toLowerCase();
    
    let score = 0;
    
    // 直接マッチ
    const directMatches = (contentLower.match(new RegExp(queryLower, 'g')) || []).length;
    score += directMatches * 10;
    
    // キーワードマッチ
    const keywordMatches = (metadataText.match(new RegExp(queryLower, 'g')) || []).length;
    score += keywordMatches * 5;
    
    // クエリ内の単語との部分マッチ
    const queryWords = queryLower.split(/\s+/);
    queryWords.forEach(word => {
      if (word.length > 2) {
        const wordMatches = (contentLower.match(new RegExp(word, 'g')) || []).length;
        score += wordMatches;
      }
    });
    
    return score;
  }

  extractSnippets(query, content, maxSnippets = 3) {
    const queryLower = query.toLowerCase();
    const sentences = content.split(/[.!?]+/);
    const matchedSentences = [];
    
    sentences.forEach((sentence, index) => {
      if (sentence.toLowerCase().includes(queryLower)) {
        matchedSentences.push({
          text: sentence.trim(),
          index
        });
      }
    });
    
    return matchedSentences
      .slice(0, maxSnippets)
      .map(s => s.text)
      .filter(text => text.length > 20);
  }
}

module.exports = DocumentProcessor;