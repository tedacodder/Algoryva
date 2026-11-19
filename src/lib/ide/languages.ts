export const LANGUAGE_IDS = ["python", "cpp", "java"] as const;
export type LanguageId = (typeof LANGUAGE_IDS)[number];

export type Snippet = { label: string; code: string };

export type LanguageSpec = {
  id: LanguageId;
  label: string;
  version: string;
  extension: string;
  commentPrefix: string;
  /** Matches the text before the cursor on a line that opens a block, so Enter adds one indent level. */
  opensBlock: RegExp;
  keywords: readonly string[];
  builtins: readonly string[];
  starter: string;
  snippets: readonly Snippet[];
};

const PYTHON_STARTER = `import sys

def solve():
    pass

if __name__ == "__main__":
    solve()
`;

const CPP_STARTER = `#include <bits/stdc++.h>
using namespace std;

void solve() {

}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    solve();
    return 0;
}
`;

const JAVA_STARTER = `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);

    }
}
`;

export const LANGUAGES: Record<LanguageId, LanguageSpec> = {
  python: {
    id: "python",
    label: "Python 3",
    version: "3.11",
    extension: "py",
    commentPrefix: "#",
    opensBlock: /:\s*$/,
    keywords: ["and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield", "True", "False", "None"],
    builtins: ["print", "len", "range", "int", "str", "float", "list", "dict", "set", "tuple", "sorted", "sum", "min", "max", "abs", "input", "enumerate", "zip", "map", "filter", "open", "sys"],
    starter: PYTHON_STARTER,
    snippets: [
      { label: "Read ints from one line", code: "a = list(map(int, input().split()))" },
      { label: "Read all input fast", code: "data = sys.stdin.buffer.read().split()" },
      { label: "Buffered output", code: "out = []\nout.append(str(answer))\nprint(\"\\n\".join(out))" },
    ],
  },
  cpp: {
    id: "cpp",
    label: "C++20",
    version: "GCC 13.2",
    extension: "cpp",
    commentPrefix: "//",
    opensBlock: /\{\s*$/,
    keywords: ["auto", "bool", "break", "case", "catch", "char", "class", "const", "constexpr", "continue", "default", "delete", "do", "double", "else", "enum", "explicit", "false", "float", "for", "friend", "if", "inline", "int", "long", "namespace", "new", "noexcept", "nullptr", "operator", "private", "protected", "public", "return", "short", "signed", "sizeof", "static", "struct", "switch", "template", "this", "throw", "true", "try", "typedef", "typename", "union", "unsigned", "using", "virtual", "void", "volatile", "while"],
    builtins: ["std", "cin", "cout", "endl", "vector", "string", "map", "set", "pair", "size_t", "sort", "min", "max", "abs", "unordered_map"],
    starter: CPP_STARTER,
    snippets: [
      { label: "Read n and an array", code: "int n;\ncin >> n;\nvector<long long> a(n);\nfor (auto& x : a) cin >> x;" },
      { label: "for loop", code: "for (int i = 0; i < n; ++i) {\n    \n}" },
      { label: "Print with newline", code: "cout << ans << '\\n';" },
    ],
  },
  java: {
    id: "java",
    label: "Java 21",
    version: "LTS",
    extension: "java",
    commentPrefix: "//",
    opensBlock: /\{\s*$/,
    keywords: ["abstract", "boolean", "break", "byte", "case", "catch", "char", "class", "continue", "default", "do", "double", "else", "enum", "extends", "final", "finally", "float", "for", "if", "implements", "import", "instanceof", "int", "interface", "long", "new", "package", "private", "protected", "public", "return", "short", "static", "super", "switch", "this", "throw", "throws", "try", "void", "volatile", "while", "var", "true", "false", "null"],
    builtins: ["System", "String", "Scanner", "BufferedReader", "InputStreamReader", "PrintWriter", "Math", "List", "ArrayList", "Map", "HashMap", "Arrays", "Collections", "Integer", "Long", "StringBuilder"],
    starter: JAVA_STARTER,
    snippets: [
      { label: "Scanner: read n and an array", code: "int n = sc.nextInt();\nlong[] a = new long[n];\nfor (int i = 0; i < n; i++) a[i] = sc.nextLong();" },
      { label: "BufferedReader lines", code: "BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\nString line;\nwhile ((line = br.readLine()) != null) {\n    \n}" },
      { label: "Fast output", code: "StringBuilder sb = new StringBuilder();\nsb.append(ans).append('\\n');\nSystem.out.print(sb);" },
    ],
  },
};

export const LANGUAGE_LIST: readonly LanguageSpec[] = LANGUAGE_IDS.map((id) => LANGUAGES[id]);

export function fileNameFor(base: string, language: LanguageId): string {
  return `${base}.${LANGUAGES[language].extension}`;
}
