# Managing Multi-Language Complexity in the Abstraction Layer

Supporting multiple programming languages introduces massive variability: different syntaxes, execution models (compiled vs. interpreted), type systems, and I/O handling. 

The **Language Abstraction Layer** solves this by hiding these differences behind a uniform interface and heavily utilizing **Driver Templates**.

Here is how the layer manages these discrepancies:

## 1. Driver Code Injection (The "Hidden" Main Function)

In a LeetCode-style system, the user rarely writes the `main()` function or handles standard input/output. They only write the core algorithm logic (e.g., `class Solution`).

The abstraction layer manages syntax differences by wrapping the user's code in language-specific **Driver Code** before execution.

*   **How it works:** The system maintains a template for every supported language. When a submission arrives, it injects the user's snippet into the template.
*   **Java Example:**
    The user writes:
    ```java
    class Solution { public int sum(int a, int b) { return a + b; } }
    ```
    The Abstraction Layer injects it into a `Main.java` template:
    ```java
    import java.util.*;
    public class Main {
        // --- USER CODE INJECTED HERE ---
        class Solution { public int sum(int a, int b) { return a + b; } }
        // -------------------------------

        public static void main(String[] args) {
            Scanner scanner = new Scanner(System.in);
            int a = scanner.nextInt();
            int b = scanner.nextInt();
            int result = new Main().new Solution().sum(a, b);
            System.out.println(result);
        }
    }
    ```
*   **Python Example:**
    The user writes:
    ```python
    class Solution:
        def sum(self, a: int, b: int) -> int: return a + b
    ```
    The injected template looks like:
    ```python
    import sys, json
    # --- USER CODE INJECTED HERE ---
    class Solution:
        def sum(self, a: int, b: int) -> int: return a + b
    # -------------------------------
    
    if __name__ == '__main__':
        input_data = json.loads(sys.stdin.read())
        res = Solution().sum(input_data['a'], input_data['b'])
        print(json.dumps(res))
    ```

This approach completely shields the core engine from having to know how Java or Python handles I/O or class instantiation.

## 2. Universal Type Mapping

Different languages represent data structures differently (e.g., Python `list` vs. Java `ArrayList` vs. C++ `std::vector`). 

The database stores problem inputs and expected outputs in a universal format (usually JSON). The **Language Driver Templates** are responsible for translating this JSON into the language's native types.

*   If the problem definition specifies the input as an `Array of Integers`:
    *   The Python driver parses the JSON array into a Python `list`.
    *   The Java driver parses the JSON array into a `int[]`.
*   The abstraction layer simply passes the JSON string to the sandbox. The language-specific driver does the rest.

## 3. The Strategy Pattern (Unified Interface)

In the judge worker's code (e.g., in Go), every language is implemented as a "Strategy" that adheres to a strict interface:

```go
type LanguageExecutor interface {
    // Generates the final source file with driver code injected
    Prepare(userCode string) string 
    
    // Handles compilation. Interpreted languages return an empty string.
    Compile(sourcePath string) (binaryPath string, err error) 
    
    // Executes the binary/script against an input file
    Run(binaryPath string, inputPath string) (Result, error) 
    
    // Language specific fairness scaling
    TimeMultiplier() float64 
    MemoryMultiplier() float64 
}
```

By enforcing this interface:
*   The core engine treats a Python script exactly the same as a compiled C++ binary.
*   **Interpreted Languages:** The `Compile()` function is essentially a "no-op" and just returns the path to the script.
*   **Compiled Languages:** The `Compile()` function invokes `g++` or `javac`. If it fails, the layer catches the error and returns a standardized `COMPILATION_ERROR` payload to the frontend.

## 4. Controlled Environments (Base Images)

To ensure consistency, the abstraction layer pairs each `LanguageExecutor` with a specific, immutable Docker image or rootfs.

*   C++ uses an image with exactly `gcc 11.2`.
*   Python uses an image with exactly `Python 3.10.4`.

This guarantees that language specifications, available standard libraries, and syntax rules are frozen and predictable for the user.
