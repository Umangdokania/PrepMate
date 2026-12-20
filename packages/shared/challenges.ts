export const challenges = {
  sql: [
    ["teams","Applications by team","Return each team name and its application count, including teams with zero applications. Sort by team name in ascending order."],
    ["empty","Teams without applications","Return only the names of teams with no applications, sorted alphabetically."],
    ["offers","Offer conversion","Return each team name and the percentage of its applications at the Offer stage. Round to one decimal place, use zero for empty teams and sort by team name."],
    ["latest","Latest application","For every team with applications, return its name, highest application ID and the stage of that application. Sort by team name."],
    ["ranking","Rank teams by volume","Return team name, application count and dense rank by descending count. Include empty teams. Sort by rank then team name."],
  ],
  code: [
    ["sum","Sum two integers","Read two space-separated integers and print their sum. Values range from −1,000,000 to 1,000,000.","1 2","3"],
    ["gcd","Greatest common divisor","Read two nonnegative integers up to one million. Print their greatest common divisor. At least one input is positive.","24 36","12"],
    ["unique","First unique character","Read a lowercase ASCII word of length 1 to 10000. Print the zero-based index of its first non-repeating character, or -1.","swiss","1"],
    ["range","Maximum subarray","Read a line of 1 to 10000 integers between −10000 and 10000. Print the largest sum of any nonempty contiguous subarray.","-2 3 -1 4 -5","6"],
    ["brackets","Balanced brackets","Read a nonempty string of up to 10000 round, square and curly brackets. Print YES for properly nested pairs and NO otherwise.","([])","YES"],
    ["pair","Pair with target sum","The first line is a target integer. The second contains space-separated integers. Print YES if two distinct positions sum to the target, otherwise NO.","8\n3 1 5","YES"],
    ["rotate","Rotate a sequence","Read a nonnegative rotation count, then a nonempty line of integers. Rotate the sequence right by that many places. Print the resulting numbers separated by spaces.","2\n1 2 3 4","3 4 1 2"],
    ["runs","Longest consecutive run","Read space-separated integers. Print the length of the longest consecutive sequence of distinct values, in any input order.","100 4 200 1 3 2","4"],
  ]
};
