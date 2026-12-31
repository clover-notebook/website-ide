# Try a function

Right-click a function in a C or C++ file and choose **Try this function**. It works where the function is written, where it is called, even if it is in another file, and on its name in the **Outline**. The **Run** menu has it too, for the function with the cursor. A panel beside the code calls only this function, with values that you change, and draws its answers. You don't need to write a `main` for it.

- Move a slider, type a value or drag on the graph. The answer follows at once.
- Change the code, and the function is built again after a short pause. The graph from before stays behind the new one, so you see what your change did.

Each answer comes from your compiled function. Nothing is guessed from the code.

## What it can answer

| The function returns                | You see                                                                                                                                        |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| A number                            | The number, and a curve                                                                                                                        |
| `bool`                              | **true** or **false**. The graph has these two rows, and the parts where it is true are filled. An `int` used as true or false stays a number. |
| A name of an `enum`                 | The name. With up to 8 names, the graph has a row for each.                                                                                    |
| A structure, or a pointer to one    | A line for each value inside, such as `center.x = 1.5`. The graph shows the first number. Click another line to draw that one.                 |
| A text, an array or a `std::vector` | What is in it. A text or a list has no graph. Of numbers behind a pointer you see only the first, because C doesn't say how many there are.    |
| Nothing                             | What it changed and what it printed                                                                                                            |

What the function prints, and what it changed behind a pointer or a reference, stands below the answer. If it crashes, throws an exception or needs more than three seconds, the panel says so. Change a value, and it goes on.

## What you can give it

| The parameter is                                            | You get                                                                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| A number                                                    | A slider and a field. The field also takes `0x1F`, `1e6` and `'a'`.                                                                   |
| `bool`                                                      | A switch                                                                                                                              |
| An `enum`                                                   | A menu of its names, up to 24. With more it is a number.                                                                              |
| A text: `char *` or `std::string`                           | A field for the text                                                                                                                  |
| Numbers in a row: `int *`, `double values[]`, `std::vector` | A field for a list, such as `5, 2, 8`. How many there are is usually another parameter, so change that one too.                       |
| A structure, by value, pointer or reference                 | A line for each value inside, such as `p.center.x`. A pointer to another structure in it starts as `NULL`. Up to 24 lines altogether. |

## The x-axis

The graph shows how the answer depends on one parameter. **Click the name of a parameter** to put it on the x-axis. Fields of structures work too.

It begins with a range that fits the value and the code:

- For real numbers from -10 to 10, for whole numbers from 0 to 20, or further if your value is larger.
- If the function compares the parameter with a number, as in `if (age >= 65)`, the graph reaches beyond that number, so that you see where the answer changes.

Below the graph you decide yourself:

- **From** and **To** take any two numbers. Your range stays until you change it.
- **Step** is the distance from one value to the next. When it is empty, there are about 160 values, or each whole number if there are fewer.
- Scroll on the graph to see more or less of it.
- **Automatic** brings the first range back.

A graph has at most 1000 answers. If your step would need more, a larger one is used, and a line below the graph says which.

## What doesn't work yet

- Functions of a class, templates, `main`, and functions that take any number of values, such as `printf`
- Parameters that nobody can type, such as `FILE *`, a pointer to a function, a union or a pointer to a pointer
- Classes with a constructor or private fields as a parameter
- Functions in a notebook. Run their cell instead.

A function that asks for input finds none. Global variables keep their values from one answer to the next, as in a program that calls the function again and again. The graph has a copy of its own, so drawing it doesn't change them.
