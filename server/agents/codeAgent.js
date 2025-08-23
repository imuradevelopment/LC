const { ChatOpenAI } = require('@langchain/openai');
const { ChatGoogleGenerativeAI } = require('@langchain/google-genai');
const { ChatPromptTemplate } = require('@langchain/core/prompts');
const { AgentExecutor, createOpenAIToolsAgent } = require('langchain/agents');
const { tool } = require('@langchain/core/tools');
const { z } = require('zod');

class CodeGenerationAgent {
  constructor() {
    this.models = new Map();
    this.agents = new Map();
  }

  initializeModel(modelType = 'gemini-1.5-pro') {
    if (this.models.has(modelType)) {
      return this.models.get(modelType);
    }

    let model;
    if (modelType === 'azure-openai' && process.env.AZURE_OPENAI_API_KEY) {
      model = new ChatOpenAI({
        azureOpenAIApiKey: process.env.AZURE_OPENAI_API_KEY,
        azureOpenAIApiInstanceName: process.env.AZURE_OPENAI_RESOURCE,
        azureOpenAIApiDeploymentName: process.env.AZURE_OPENAI_DEPLOY,
        azureOpenAIApiVersion: process.env.AZURE_OPENAI_GA_VERSION,
        temperature: 0.1,
      });
    } else if (modelType.startsWith('gemini') && process.env.GEMINI_API_KEY) {
      model = new ChatGoogleGenerativeAI({
        apiKey: process.env.GEMINI_API_KEY,
        modelName: modelType,
        temperature: 0.1,
      });
    } else {
      throw new Error(`No API key found for ${modelType}`);
    }

    this.models.set(modelType, model);
    return model;
  }

  createOpenAITools() {
    // OpenAI用のツール（従来通り）
    const codeValidatorTool = tool(
      async ({ code, language }) => {
        try {
          const validation = this.validateCodeBasics(code, language);
          return JSON.stringify({
            valid: validation.valid,
            issues: validation.issues,
            suggestions: validation.suggestions
          });
        } catch (error) {
          return JSON.stringify({ 
            valid: false, 
            error: error.message
          });
        }
      },
      {
        name: 'code_validator',
        description: 'コードの構文エラーとベストプラクティスを検証します',
        schema: z.object({
          code: z.string().describe('検証するコード'),
          language: z.string().describe('プログラミング言語 (js, python, html, etc.)')
        })
      }
    );

    const codeFormatterTool = tool(
      async ({ code, language }) => {
        try {
          const formatted = this.formatCode(code, language);
          return formatted;
        } catch (error) {
          return code;
        }
      },
      {
        name: 'code_formatter',
        description: '言語の規則に従ってコードを整形します',
        schema: z.object({
          code: z.string().describe('整形するコード'),
          language: z.string().describe('プログラミング言語')
        })
      }
    );

    const syntaxCheckerTool = tool(
      async ({ code, language }) => {
        try {
          const analysis = this.analyzeSyntax(code, language);
          return JSON.stringify(analysis);
        } catch (error) {
          return JSON.stringify({ 
            status: 'error', 
            message: '構文解析に失敗しました' 
          });
        }
      },
      {
        name: 'syntax_checker',
        description: 'コードの構文をチェックして提案を行います',
        schema: z.object({
          code: z.string().describe('解析するコード'),
          language: z.string().describe('プログラミング言語')
        })
      }
    );

    return [codeValidatorTool, codeFormatterTool, syntaxCheckerTool];
  }

  createGeminiTools() {
    // Gemini用のツール（bindTools形式）
    const codeValidatorTool = {
      name: 'code_validator',
      description: 'コードの構文エラーとベストプラクティスを検証します',
      schema: z.object({
        code: z.string().describe('検証するコード'),
        language: z.string().describe('プログラミング言語 (js, python, html, etc.)')
      }),
      func: async ({ code, language }) => {
        try {
          const validation = this.validateCodeBasics(code, language);
          return JSON.stringify({
            valid: validation.valid,
            issues: validation.issues,
            suggestions: validation.suggestions
          });
        } catch (error) {
          return JSON.stringify({ 
            valid: false, 
            error: error.message
          });
        }
      }
    };

    const codeFormatterTool = {
      name: 'code_formatter',
      description: '言語の規則に従ってコードを整形します',
      schema: z.object({
        code: z.string().describe('整形するコード'),
        language: z.string().describe('プログラミング言語')
      }),
      func: async ({ code, language }) => {
        try {
          const formatted = this.formatCode(code, language);
          return formatted;
        } catch (error) {
          return code;
        }
      }
    };

    const syntaxCheckerTool = {
      name: 'syntax_checker', 
      description: 'コードの構文をチェックして提案を行います',
      schema: z.object({
        code: z.string().describe('解析するコード'),
        language: z.string().describe('プログラミング言語')
      }),
      func: async ({ code, language }) => {
        try {
          const analysis = this.analyzeSyntax(code, language);
          return JSON.stringify(analysis);
        } catch (error) {
          return JSON.stringify({ 
            status: 'error', 
            message: '構文解析に失敗しました' 
          });
        }
      }
    };

    return [codeValidatorTool, codeFormatterTool, syntaxCheckerTool];
  }

  validateCodeBasics(code, language) {
    const issues = [];
    const suggestions = [];

    if (language === 'javascript' || language === 'js' || language === 'typescript') {
      if (!code.includes('const') && !code.includes('let') && !code.includes('var')) {
        suggestions.push('const/letを使用した変数宣言を検討してください');
      }
      if (code.includes('==') && !code.includes('===')) {
        issues.push('比較には==ではなく===を使用してください');
      }
      if (code.includes('var ')) {
        suggestions.push('varの代わりにconst/letの使用を検討してください');
      }
    }

    if (language === 'python') {
      if (!code.includes('def ') && code.length > 50) {
        suggestions.push('コードを関数に分割することを検討してください');
      }
      if (code.includes('    ') && code.includes('\t')) {
        issues.push('インデントが一貫していません：タブとスペースが混在しています');
      }
    }

    if (language === 'html') {
      if (!code.includes('<!DOCTYPE') && code.includes('<html')) {
        suggestions.push('HTML5のDOCTYPE宣言を追加してください');
      }
      if (code.includes('<img') && !code.includes('alt=')) {
        suggestions.push('アクセシビリティのために画像にalt属性を追加してください');
      }
    }

    return {
      valid: issues.length === 0,
      issues,
      suggestions
    };
  }

  formatCode(code, language) {
    if (language === 'javascript' || language === 'js' || language === 'typescript') {
      return code
        .replace(/;(\s*\n)/g, ';\n')
        .replace(/{\s*\n/g, '{\n  ')
        .replace(/\n\s*}/g, '\n}');
    }
    
    if (language === 'html') {
      return code
        .replace(/></g, '>\n<')
        .replace(/^\s+|\s+$/gm, '');
    }
    
    return code;
  }

  analyzeSyntax(code, language) {
    const analysis = {
      language,
      lineCount: code.split('\n').length,
      complexity: 'low',
      features: []
    };

    if (language === 'javascript' || language === 'typescript') {
      if (code.includes('async') || code.includes('await')) {
        analysis.features.push('async/await');
      }
      if (code.includes('=>')) {
        analysis.features.push('アロー関数');
      }
      if (code.includes('class ')) {
        analysis.features.push('ES6クラス');
      }
    }

    if (language === 'python') {
      if (code.includes('def ')) {
        analysis.features.push('関数');
      }
      if (code.includes('class ')) {
        analysis.features.push('クラス');
      }
      if (code.includes('import ') || code.includes('from ')) {
        analysis.features.push('モジュール');
      }
    }

    return analysis;
  }

  async initializeOpenAIAgent(model, tools) {
    // Azure OpenAI用の従来のエージェント
    const prompt = ChatPromptTemplate.fromMessages([
      ['system', `あなたは専門的なコード生成エージェントです。利用可能なツールを使用できます。

機能:
1. どのプログラミング言語でも、きれいでコメント付きのコードを生成
2. code_validatorツールでコード品質をチェック
3. code_formatterツールでコードを適切に整形
4. syntax_checkerツールでコード複雑度を解析
5. 生成されたコードの詳細な説明を提供

以下の手順に従ってください:
1. リクエストされたコードを生成
2. code_validatorツールを使用してコードを検証
3. 必要に応じてcode_formatterツールでコードを整形
4. syntax_checkerツールでコードを解析
5. 包括的な日本語説明を提供

最終回答では、コードを三重バッククォートで囲み、その下に日本語の説明を記述してください。`],
      ['human', '{input}'],
      ['placeholder', '{agent_scratchpad}']
    ]);

    const agent = await createOpenAIToolsAgent({
      llm: model,
      tools,
      prompt
    });

    return new AgentExecutor({
      agent,
      tools,
      verbose: false,
      maxIterations: 5
    });
  }

  async initializeGeminiAgent(model) {
    // Geminiは現在ツール呼び出しに制限があるため、シンプルなチェーン方式を使用
    const prompt = ChatPromptTemplate.fromMessages([
      ['system', `あなたは専門的なコード生成AIです。以下の手順でコードを生成してください:

1. リクエストされたコードを生成
2. 生成したコードを内部で検証・分析
3. 日本語で詳細に説明

内部で以下の検証を行ってください:
- コードの品質とベストプラクティスの確認
- 構文の正確性チェック
- セキュリティとパフォーマンスの考慮

必ず以下の形式で回答してください:
\`\`\`言語名
[生成されたコード]
\`\`\`

[コードの詳細な日本語説明]`],
      ['human', '{input}']
    ]);

    return {
      model,
      prompt,
      invoke: async ({ input }) => {
        try {
          const chain = prompt.pipe(model);
          const result = await chain.invoke({ input });
          return { output: result.content };
        } catch (error) {
          console.error('Gemini agent error:', error);
          throw error;
        }
      }
    };
  }

  async initializeAgent(modelType = 'gemini-1.5-pro') {
    const agentKey = `agent_${modelType}`;
    if (this.agents.has(agentKey)) {
      return this.agents.get(agentKey);
    }

    const model = this.initializeModel(modelType);
    let agent;

    if (modelType === 'azure-openai') {
      // Azure OpenAI用のエージェント
      const tools = this.createOpenAITools();
      agent = await this.initializeOpenAIAgent(model, tools);
    } else if (modelType.startsWith('gemini')) {
      // Gemini用のエージェント
      agent = await this.initializeGeminiAgent(model);
    }

    this.agents.set(agentKey, agent);
    return agent;
  }

  async generateCode(prompt, language = 'javascript', modelType = 'gemini-1.5-pro') {
    try {
      const agent = await this.initializeAgent(modelType);

      const enhancedPrompt = `${language}で以下のコードを生成してください: ${prompt}

要件:
1. きれいで読みやすいコードをコメント付きで記述
2. ${language}のベストプラクティスに従う
3. コードを検証・整形
4. コードの動作と使用方法を日本語で詳しく説明

言語: ${language}`;

      const result = await agent.invoke({ input: enhancedPrompt });
      const output = result.output || result;

      // Extract code and explanation
      const code = this.extractCodeFromResponse(output);
      const explanation = this.extractExplanationFromResponse(output);
      
      // Basic validation for all models
      const validation = this.validateCodeBasics(code, language);

      return {
        code,
        explanation,
        language,
        model: modelType,
        validation,
        agentUsed: modelType === 'azure-openai' ? 'OpenAI Tools Agent' : `Gemini ${modelType} Agent`
      };

    } catch (error) {
      console.error('Error in code generation:', error);
      throw new Error(`コード生成に失敗しました: ${error.message}`);
    }
  }

  extractCodeFromResponse(response) {
    const codeBlockRegex = /```(?:javascript|js|python|py|html|css|sql|java|go|typescript|ts)?\s*\n(.*?)\n```/s;
    const match = response.match(codeBlockRegex);
    
    if (match) {
      return match[1].trim();
    }
    
    return response.trim();
  }

  extractExplanationFromResponse(response) {
    const parts = response.split(/```[\s\S]*?```/);
    
    if (parts.length > 1) {
      return parts[parts.length - 1].trim();
    }
    
    // Extract explanation from the response
    const lines = response.split('\n');
    const explanationLines = lines.filter(line => 
      !line.startsWith('```') && 
      line.trim().length > 0
    );
    
    if (explanationLines.length > 0) {
      return explanationLines.join('\n').trim();
    }
    
    return 'コードが生成されました。';
  }
}

const codeAgent = new CodeGenerationAgent();

module.exports = {
  generateCode: async (prompt, language, model) => {
    return await codeAgent.generateCode(prompt, language, model);
  }
};